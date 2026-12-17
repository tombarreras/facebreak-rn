// ML Kit face detection on an RGBA frame (contracts/face-detector-module.md). The frame bytes are
// copied into a CGImage, handed to ML Kit and released when detection completes; nothing is kept,
// written or logged (FR-021).
import CoreGraphics
import ExpoModulesCore
import MLKitFaceDetection
import MLKitVision
import UIKit

struct DetectOptions: Record {
  @Field var performanceMode: String = "fast"
  @Field var minFaceSize: Double = 0.1
}

final class FaceDetectionException: GenericException<String> {
  override var code: String { "ERR_FACE_DETECTION" }
  override var reason: String { param }
}

public final class FaceDetectorModule: Module {
  // One detector per performance mode and minimum size, created lazily, released in OnDestroy.
  private var detectors: [String: FaceDetector] = [:]
  private let lock = NSLock()

  private func detector(for options: DetectOptions) -> FaceDetector {
    let accurate = options.performanceMode == "accurate"
    let key = "\(accurate ? "accurate" : "fast"):\(options.minFaceSize)"
    lock.lock()
    defer { lock.unlock() }
    if let existing = detectors[key] { return existing }
    let mlOptions = FaceDetectorOptions()
    mlOptions.performanceMode = accurate ? .accurate : .fast
    mlOptions.landmarkMode = .none
    mlOptions.contourMode = .none
    mlOptions.classificationMode = .none
    mlOptions.minFaceSize = CGFloat(options.minFaceSize)
    let created = FaceDetector.faceDetector(options: mlOptions)
    detectors[key] = created
    return created
  }

  private static func makeImage(_ bytes: Data, width: Int, height: Int) -> UIImage? {
    guard let provider = CGDataProvider(data: bytes as CFData) else { return nil }
    guard let cgImage = CGImage(
      width: width,
      height: height,
      bitsPerComponent: 8,
      bitsPerPixel: 32,
      bytesPerRow: width * 4,
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
      provider: provider,
      decode: nil,
      shouldInterpolate: false,
      intent: .defaultIntent
    ) else { return nil }
    return UIImage(cgImage: cgImage, scale: 1, orientation: .up)
  }

  public func definition() -> ModuleDefinition {
    Name("FaceDetector")

    // The frame arrives as Data, not a Uint8Array: expo copies a Data argument out of the JS heap on the
    // JS thread, while a Uint8Array's memory would be read on the async queue (the Android crash of run
    // 50140798225, research A-43).
    AsyncFunction("detectFaces") { (bytes: Data, width: Int, height: Int, options: DetectOptions, promise: Promise) in
      guard width > 0, height > 0, bytes.count == width * height * 4 else {
        promise.reject(FaceDetectionException("Expected \(width * height * 4) RGBA bytes for \(width)x\(height), got \(bytes.count)"))
        return
      }
      guard let image = Self.makeImage(bytes, width: width, height: height) else {
        promise.reject(FaceDetectionException("Could not build an image from the frame"))
        return
      }
      let visionImage = VisionImage(image: image)
      visionImage.orientation = .up
      self.detector(for: options).process(visionImage) { faces, error in
        if let error = error {
          promise.reject(FaceDetectionException(error.localizedDescription))
          return
        }
        let boxes: [[String: Int]] = (faces ?? []).map { face in
          let frame = face.frame
          return [
            "left": lround(Double(frame.minX)),
            "top": lround(Double(frame.minY)),
            "right": lround(Double(frame.maxX)),
            "bottom": lround(Double(frame.maxY)),
          ]
        }
        promise.resolve(boxes)
      }
    }

    OnDestroy {
      self.lock.lock()
      self.detectors.removeAll()
      self.lock.unlock()
    }
  }
}
