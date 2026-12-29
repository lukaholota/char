import Foundation
import Vision
import CoreImage
import AppKit
/// cut <список>: рядок — картинка, TAB, куди покласти маску png.
let ctx = CIContext()
let lines = try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).split(separator: "\n")
for line in lines { autoreleasepool {
  let p = line.split(separator: "\t").map(String.init)
  guard let image = CIImage(contentsOf: URL(fileURLWithPath: p[0])) else { print("НЕ ЧИТАЄТЬСЯ", p[0]); return }
  let handler = VNImageRequestHandler(ciImage: image)
  let ask = VNGenerateForegroundInstanceMaskRequest()
  do { try handler.perform([ask]) } catch { print("ПОМИЛКА", p[0], error); return }
  guard let found = ask.results?.first, let mask = try? found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler) else { print("ПОРОЖНЬО", p[0]); return }
  let out = CIImage(cvPixelBuffer: mask)
  try! ctx.writePNGRepresentation(of: out, to: URL(fileURLWithPath: p[1]), format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
} }
