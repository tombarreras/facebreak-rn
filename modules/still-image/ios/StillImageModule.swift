// Still images (004 contracts/still-image-module.md): decode once with EXIF orientation, cap the size,
// composite onto an opaque fill and write a JPEG working copy; keep a working copy decoded and render
// planned viewports of it to RGBA. No business rules (the plan comes from the core). Image bytes are
// never logged, sent or written anywhere but destPath; the photo library is never touched (FR-021,
// FR-003).
import CoreGraphics
import ExpoModulesCore
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct PrepareOptions: Record {
  @Field var maxSide: Int = 4096
  @Field var fill: String = "#444444"
  @Field var quality: Int = 95
}

final class ImageDecodeException: GenericException<String> {
  override var code: String { "ERR_IMAGE_DECODE" }
  override var reason: String { param }
}

final class ImageWriteException: GenericException<String> {
  override var code: String { "ERR_IMAGE_WRITE" }
  override var reason: String { param }
}

final class ImageHandleException: GenericException<Int> {
  override var code: String { "ERR_IMAGE_HANDLE" }
  override var reason: String { "Unknown image handle \(param)" }
}

final class ImageRenderException: GenericException<String> {
  override var code: String { "ERR_IMAGE_RENDER" }
  override var reason: String { param }
}

public final class StillImageModule: Module {
  private var images: [Int: CGImage] = [:]
  private var nextHandle = 1
  private let lock = NSLock()

  private static func fileURL(_ pathOrUri: String) -> URL {
    if let url = URL(string: pathOrUri), url.scheme != nil { return url }
    return URL(fileURLWithPath: pathOrUri)
  }

  private static func fillColor(_ hex: String) -> CGColor {
    var value: UInt64 = 0x444444
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    if digits.count == 6, let parsed = UInt64(digits, radix: 16) { value = parsed }
    let r = CGFloat((value >> 16) & 0xFF) / 255
    let g = CGFloat((value >> 8) & 0xFF) / 255
    let b = CGFloat(value & 0xFF) / 255
    return CGColor(colorSpace: CGColorSpaceCreateDeviceRGB(), components: [r, g, b, 1]) ?? CGColor(gray: 0.27, alpha: 1)
  }

  public func definition() -> ModuleDefinition {
    Name("StillImage")

    AsyncFunction("prepareImage") { (sourceUri: String, destPath: String, options: PrepareOptions) -> [String: Int] in
      let source = Self.fileURL(sourceUri)
      guard let imageSource = CGImageSourceCreateWithURL(source as CFURL, nil), CGImageSourceGetCount(imageSource) > 0 else {
        throw ImageDecodeException("Not an image the system can decode")
      }
      // The thumbnail API decodes at most maxSide pixels (never upscaling) and applies the EXIF
      // orientation, all eight, with WithTransform (research §2).
      let thumbnailOptions: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: max(1, options.maxSide),
        kCGImageSourceShouldCacheImmediately: true,
      ]
      guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(imageSource, 0, thumbnailOptions as CFDictionary) else {
        throw ImageDecodeException("Not an image the system can decode")
      }
      let width = thumbnail.width
      let height = thumbnail.height
      guard width > 0, height > 0,
        let context = CGContext(
          data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
          space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
      else {
        throw ImageDecodeException("Could not draw the image")
      }
      let bounds = CGRect(x: 0, y: 0, width: width, height: height)
      // Transparent pixels become the fill (spec Edge Cases, A-24).
      context.setFillColor(Self.fillColor(options.fill))
      context.fill(bounds)
      context.interpolationQuality = .default
      context.draw(thumbnail, in: bounds)
      guard let working = context.makeImage() else { throw ImageDecodeException("Could not draw the image") }

      // Written to a temporary name and renamed: nothing is partially written.
      let dest = Self.fileURL(destPath)
      let temp = dest.deletingLastPathComponent().appendingPathComponent(dest.lastPathComponent + ".tmp")
      do {
        try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
      } catch {
        throw ImageWriteException(error.localizedDescription)
      }
      guard let destination = CGImageDestinationCreateWithURL(temp as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw ImageWriteException("Could not create the working copy")
      }
      let quality = Double(min(100, max(0, options.quality))) / 100
      CGImageDestinationAddImage(destination, working, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
      guard CGImageDestinationFinalize(destination) else {
        try? FileManager.default.removeItem(at: temp)
        throw ImageWriteException("Could not write the working copy")
      }
      do {
        if FileManager.default.fileExists(atPath: dest.path) { try FileManager.default.removeItem(at: dest) }
        try FileManager.default.moveItem(at: temp, to: dest)
      } catch {
        try? FileManager.default.removeItem(at: temp)
        throw ImageWriteException(error.localizedDescription)
      }
      return ["width": width, "height": height]
    }

    AsyncFunction("openImage") { (path: String) -> Int in
      let url = Self.fileURL(path)
      guard let imageSource = CGImageSourceCreateWithURL(url as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(imageSource, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
      else {
        throw ImageDecodeException("Could not open the working copy")
      }
      self.lock.lock()
      defer { self.lock.unlock() }
      let handle = self.nextHandle
      self.nextHandle += 1
      self.images[handle] = image
      return handle
    }

    // Returned as Data (copied to a JS Uint8Array on the JS thread), never read from the JS heap on the
    // module queue (002 research A-43).
    AsyncFunction("renderViewport") { (handle: Int, frameWidth: Int, frameHeight: Int, rects: [Double], fill: String) -> Data in
      self.lock.lock()
      let stored = self.images[handle]
      self.lock.unlock()
      guard let image = stored else { throw ImageHandleException(handle) }
      guard frameWidth >= 1, frameHeight >= 1, frameWidth <= 2048, frameHeight <= 2048 else {
        throw ImageRenderException("Frame \(frameWidth)x\(frameHeight) is outside 1..2048")
      }
      let bytesPerRow = frameWidth * 4
      guard let context = CGContext(
        data: nil, width: frameWidth, height: frameHeight, bitsPerComponent: 8, bytesPerRow: bytesPerRow,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else {
        throw ImageRenderException("Could not allocate the frame")
      }
      context.setFillColor(Self.fillColor(fill))
      context.fill(CGRect(x: 0, y: 0, width: frameWidth, height: frameHeight))
      if rects.count == 8 {
        let source = CGRect(x: rects[0], y: rects[1], width: rects[2] - rects[0], height: rects[3] - rects[1])
        // CGImage.cropping uses the image's top-left origin; the context's origin is bottom-left.
        if let cropped = image.cropping(to: source) {
          let dest = CGRect(x: rects[4], y: Double(frameHeight) - rects[7], width: rects[6] - rects[4], height: rects[7] - rects[5])
          context.interpolationQuality = .default
          context.draw(cropped, in: dest)
        }
      }
      guard let data = context.data else { throw ImageRenderException("Could not read the frame") }
      return Data(bytes: data, count: bytesPerRow * frameHeight)
    }

    AsyncFunction("closeImage") { (handle: Int) in
      self.lock.lock()
      self.images.removeValue(forKey: handle)
      self.lock.unlock()
    }

    OnDestroy {
      self.lock.lock()
      self.images.removeAll()
      self.lock.unlock()
    }
  }
}
