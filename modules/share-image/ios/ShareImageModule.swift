// Share images (005 contracts/share-image-module.md): measure text with the system font and draw a
// ShareComposition from the core, in order, to a JPEG (quality 1.0, no metadata). No business rules:
// every position, size and colour comes from the composition. Image bytes are never logged, sent or
// written anywhere but destPath (via <destPath>.part and a rename); the photo library is never
// touched (FR-017, FR-025, FR-027). CoreGraphics, CoreText and ImageIO only.
import CoreGraphics
import CoreText
import ExpoModulesCore
import Foundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

final class ShareInputException: GenericException<String> {
  override var code: String { "ERR_SHARE_INPUT" }
  override var reason: String { param }
}

final class ShareDecodeException: GenericException<String> {
  override var code: String { "ERR_SHARE_DECODE" }
  override var reason: String { param }
}

final class ShareRenderException: GenericException<String> {
  override var code: String { "ERR_SHARE_RENDER" }
  override var reason: String { param }
}

final class ShareWriteException: GenericException<String> {
  override var code: String { "ERR_SHARE_WRITE" }
  override var reason: String { param }
}

private let maxSide = 4096

private func number(_ dict: [String: Any], _ key: String) throws -> CGFloat {
  guard let value = dict[key] as? NSNumber else { throw ShareInputException("Missing \(key)") }
  return CGFloat(value.doubleValue)
}

private func rect(_ value: Any?) throws -> CGRect {
  guard let dict = value as? [String: Any] else { throw ShareInputException("Missing rectangle") }
  let left = try number(dict, "left")
  let top = try number(dict, "top")
  let right = try number(dict, "right")
  let bottom = try number(dict, "bottom")
  return CGRect(x: left, y: top, width: right - left, height: bottom - top)
}

/// CSS colours as the core writes them: #RRGGBB, #RRGGBBAA (CSS order) and rgba(r,g,b,a).
func parseCssColor(_ value: String) throws -> CGColor {
  let v = value.trimmingCharacters(in: .whitespaces)
  let space = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
  var r: CGFloat = 0
  var g: CGFloat = 0
  var b: CGFloat = 0
  var a: CGFloat = 1
  if v.hasPrefix("#") {
    let hex = String(v.dropFirst())
    guard let n = UInt64(hex, radix: 16), hex.count == 6 || hex.count == 8 else { throw ShareInputException("Invalid colour") }
    let rgb = hex.count == 8 ? n >> 8 : n
    r = CGFloat((rgb >> 16) & 0xFF) / 255
    g = CGFloat((rgb >> 8) & 0xFF) / 255
    b = CGFloat(rgb & 0xFF) / 255
    if hex.count == 8 { a = CGFloat(n & 0xFF) / 255 }
  } else if v.hasPrefix("rgb"), let open = v.firstIndex(of: "("), let close = v.lastIndex(of: ")") {
    let parts = v[v.index(after: open)..<close].split(separator: ",").map { Double($0.trimmingCharacters(in: .whitespaces)) }
    guard parts.count == 3 || parts.count == 4, parts.allSatisfy({ $0 != nil }) else { throw ShareInputException("Invalid colour") }
    r = CGFloat(parts[0]!) / 255
    g = CGFloat(parts[1]!) / 255
    b = CGFloat(parts[2]!) / 255
    if parts.count == 4 { a = CGFloat(min(1, max(0, parts[3]!))) }
  } else {
    throw ShareInputException("Invalid colour")
  }
  return CGColor(colorSpace: space, components: [r, g, b, a]) ?? CGColor(gray: 0, alpha: a)
}

/// The system font: regular or semibold, optionally italic.
func shareFont(weight: String, italic: Bool, size: CGFloat) -> CTFont {
  var font = UIFont.systemFont(ofSize: size, weight: weight == "semibold" ? .semibold : .regular)
  if italic, let descriptor = font.fontDescriptor.withSymbolicTraits(.traitItalic) {
    font = UIFont(descriptor: descriptor, size: size)
  }
  return font as CTFont
}

private func line(_ text: String, font: CTFont, color: CGColor? = nil) -> CTLine {
  var attributes: [NSAttributedString.Key: Any] = [NSAttributedString.Key(kCTFontAttributeName as String): font]
  if let color = color { attributes[NSAttributedString.Key(kCTForegroundColorAttributeName as String)] = color }
  return CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
}

public final class ShareImageModule: Module {
  /// Copies a JPEG without its APP1 (Exif, XMP) and APP13 (Photoshop, IPTC) segments; everything from
  /// the first SOS marker on is copied unchanged. Returns the input if it is not a well-formed JPEG.
  static func stripMetadata(_ jpeg: Data) -> Data {
    let bytes = [UInt8](jpeg)
    guard bytes.count > 4, bytes[0] == 0xFF, bytes[1] == 0xD8 else { return jpeg }
    var out = Data([0xFF, 0xD8])
    var i = 2
    while i + 4 <= bytes.count, bytes[i] == 0xFF {
      let marker = bytes[i + 1]
      if marker == 0xDA { break }
      let length = (Int(bytes[i + 2]) << 8) | Int(bytes[i + 3])
      let end = i + 2 + length
      guard length >= 2, end <= bytes.count else { return jpeg }
      if marker != 0xE1 && marker != 0xED { out.append(contentsOf: bytes[i..<end]) }
      i = end
    }
    out.append(contentsOf: bytes[i...])
    return out
  }

  private static func fileURL(_ pathOrUri: String) -> URL {
    if let url = URL(string: pathOrUri), url.scheme != nil { return url }
    return URL(fileURLWithPath: pathOrUri)
  }

  /// Draws a CGImage into `dest` (top-left coordinates) in the flipped context.
  private static func drawImage(_ image: CGImage, in dest: CGRect, context: CGContext) {
    context.saveGState()
    context.translateBy(x: dest.minX, y: dest.maxY)
    context.scaleBy(x: 1, y: -1)
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: dest.width, height: dest.height))
    context.restoreGState()
  }

  private static func drawPhoto(_ photo: [String: Any], frameRgba: Data, width: Int, height: Int, context: CGContext) throws {
    switch photo["kind"] as? String {
    case "frame":
      let fw = Int(try number(photo, "width"))
      let fh = Int(try number(photo, "height"))
      guard fw >= 1, fh >= 1, frameRgba.count == fw * fh * 4, let provider = CGDataProvider(data: frameRgba as CFData),
        let image = CGImage(
          width: fw, height: fh, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: fw * 4,
          space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider, decode: nil,
          shouldInterpolate: true, intent: .defaultIntent)
      else { throw ShareInputException("Frame bytes do not match \(fw)x\(fh)") }
      context.saveGState()
      // The front lens shows a mirror image: the photo is flipped about the output centre (FR-008).
      if (photo["mirrored"] as? Bool) == true {
        context.translateBy(x: CGFloat(width), y: 0)
        context.scaleBy(x: -1, y: 1)
      }
      let dest = try rect(photo["dest"])
      drawImage(image, in: dest, context: context)
      context.restoreGState()
    case "working-copy":
      guard let source = photo["source"] as? [String: Any], photo["dest"] is [String: Any] else { return }
      guard let path = photo["path"] as? String,
        let imageSource = CGImageSourceCreateWithURL(fileURL(path) as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(imageSource, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
      else { throw ShareDecodeException("Could not decode the working copy") }
      // Only the visible rectangle is drawn (§3); cropping uses the image's top-left origin.
      let sourceRect = try rect(source)
      let dest = try rect(photo["dest"])
      guard let cropped = image.cropping(to: sourceRect) else { throw ShareDecodeException("Could not crop the working copy") }
      drawImage(cropped, in: dest, context: context)
    default:
      throw ShareInputException("Unknown photo kind")
    }
  }

  private static func drawBox(_ box: [String: Any], context: CGContext) throws {
    let r = try rect(box["rect"])
    let boxRadius = try number(box, "radius")
    let radius = min(boxRadius, min(r.width, r.height) / 2)
    guard let shadow = box["shadow"] as? [String: Any], let colour = box["color"] as? String, let shadowColour = shadow["color"] as? String else {
      throw ShareInputException("Invalid box")
    }
    let lineWidth = try number(box, "strokeWidth")
    let dx = try number(shadow, "dx")
    let dy = try number(shadow, "dy")
    let shadowColor = try parseCssColor(shadowColour)
    let boxColor = try parseCssColor(colour)
    context.setLineWidth(lineWidth)
    // The shadow copy first, offset like the on-screen box (002 A-9), then the box in its colour.
    context.setStrokeColor(shadowColor)
    context.addPath(CGPath(roundedRect: r.offsetBy(dx: dx, dy: dy), cornerWidth: max(0, radius), cornerHeight: max(0, radius), transform: nil))
    context.strokePath()
    context.setStrokeColor(boxColor)
    context.addPath(CGPath(roundedRect: r, cornerWidth: max(0, radius), cornerHeight: max(0, radius), transform: nil))
    context.strokePath()
  }

  private static func drawText(_ run: [String: Any], context: CGContext) throws {
    guard let text = run["text"] as? String, let weight = run["weight"] as? String, let colour = run["color"] as? String else {
      throw ShareInputException("Invalid text run")
    }
    let size = try number(run, "size")
    let font = shareFont(weight: weight, italic: (run["italic"] as? Bool) == true, size: size)
    let textColor = try parseCssColor(colour)
    let ctLine = line(text, font: font, color: textColor)
    let width = CGFloat(CTLineGetTypographicBounds(ctLine, nil, nil, nil))
    let x = try number(run, "x")
    let baseline = try number(run, "baseline")
    var start = x
    if (run["align"] as? String) == "right" {
      // Right-aligned (RTL) runs end at x by their ink, not their advance: an italic run's ink leans
      // past its advance on the right, and in an RTL header that edge faces the text before the logo,
      // where it ate most of the space (005 A-39). Upright text has no such overhang.
      let overhang = max(0, CTLineGetImageBounds(ctLine, nil).maxX - width)
      start = x - width - overhang
    }
    context.saveGState()
    if let shadow = run["shadow"] as? [String: Any], let shadowColour = shadow["color"] as? String {
      // Shadow offsets are in the base space (y up), unaffected by the flipped CTM.
      let dx = try number(shadow, "dx")
      let dy = try number(shadow, "dy")
      let blur = try number(shadow, "radius")
      let color = try parseCssColor(shadowColour)
      context.setShadow(offset: CGSize(width: dx, height: -dy), blur: blur, color: color)
    }
    // The platform shapes the text (BiDi, ligatures); it is never mirrored.
    context.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
    context.textPosition = CGPoint(x: start, y: baseline)
    CTLineDraw(ctLine, context)
    context.restoreGState()
  }

  private static func draw(_ composition: [String: Any], frameRgba: Data) throws -> CGImage {
    let width = Int(try number(composition, "width"))
    let height = Int(try number(composition, "height"))
    guard width >= 1, height >= 1, width <= maxSide, height <= maxSide else { throw ShareInputException("Size \(width)x\(height) is outside 1..\(maxSide)") }
    guard let context = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { throw ShareRenderException("Could not allocate the image") }
    // Top-left coordinates, as the composition is written.
    context.translateBy(x: 0, y: CGFloat(height))
    context.scaleBy(x: 1, y: -1)
    let background = try parseCssColor(composition["background"] as? String ?? "#444444")
    context.setFillColor(background)
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    guard let photo = composition["photo"] as? [String: Any] else { throw ShareInputException("Missing photo") }
    try drawPhoto(photo, frameRgba: frameRgba, width: width, height: height, context: context)
    if let box = composition["box"] as? [String: Any] { try drawBox(box, context: context) }
    for band in composition["bands"] as? [[String: Any]] ?? [] {
      guard let colour = band["color"] as? String else { throw ShareInputException("Invalid band") }
      let fill = try parseCssColor(colour)
      let bandRect = try rect(band["rect"])
      context.setFillColor(fill)
      context.fill(bandRect)
    }
    for run in composition["texts"] as? [[String: Any]] ?? [] { try drawText(run, context: context) }
    guard let image = context.makeImage() else { throw ShareRenderException("Could not finish the image") }
    return image
  }

  public func definition() -> ModuleDefinition {
    Name("ShareImage")

    // Synchronous: one call per share with every word and character (research §6).
    Function("measureText") { (itemsJson: String, sizePx: Double) -> [Double] in
      guard let data = itemsJson.data(using: .utf8), let items = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
        throw ShareInputException("Invalid items")
      }
      return items.map { item in
        let font = shareFont(weight: item["weight"] as? String ?? "regular", italic: (item["italic"] as? Bool) == true, size: CGFloat(sizePx))
        return Double(CTLineGetTypographicBounds(line(item["text"] as? String ?? "", font: font), nil, nil, nil))
      }
    }

    // The frame arrives as Data, copied out of the JS heap on the JS thread (002 A-45).
    AsyncFunction("composeShareImage") { (compositionJson: String, destPath: String, frameRgba: Data) -> [String: Int] in
      guard let data = compositionJson.data(using: .utf8), let composition = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
        throw ShareInputException("Invalid composition")
      }
      let image = try Self.draw(composition, frameRgba: frameRgba)
      let dest = Self.fileURL(destPath)
      let part = dest.deletingLastPathComponent().appendingPathComponent(dest.lastPathComponent + ".part")
      do {
        try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
      } catch {
        throw ShareWriteException(error.localizedDescription)
      }
      // Quality 1.0 and no metadata dictionary. ImageIO still writes a small Exif (APP1) and
      // Photoshop (APP13) segment, so they are dropped before the file is written (FR-017, A-38).
      let encoded = NSMutableData()
      guard let destination = CGImageDestinationCreateWithData(encoded as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw ShareWriteException("Could not create the share image")
      }
      CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 1.0] as CFDictionary)
      guard CGImageDestinationFinalize(destination) else {
        throw ShareWriteException("Could not write the share image")
      }
      do {
        try Self.stripMetadata(encoded as Data).write(to: part)
      } catch {
        try? FileManager.default.removeItem(at: part)
        throw ShareWriteException(error.localizedDescription)
      }
      do {
        if FileManager.default.fileExists(atPath: dest.path) { try FileManager.default.removeItem(at: dest) }
        try FileManager.default.moveItem(at: part, to: dest)
      } catch {
        try? FileManager.default.removeItem(at: part)
        try? FileManager.default.removeItem(at: dest)
        throw ShareWriteException(error.localizedDescription)
      }
      let attributes = try? FileManager.default.attributesOfItem(atPath: dest.path)
      let bytes = (attributes?[.size] as? NSNumber)?.intValue ?? 0
      return ["width": image.width, "height": image.height, "bytes": bytes]
    }
  }
}
