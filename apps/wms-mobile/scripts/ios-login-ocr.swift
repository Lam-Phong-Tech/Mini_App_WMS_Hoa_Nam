// Cloud validation helper only; recognizes the fresh, empty login screenshot.
import Foundation
import ImageIO
import Vision

guard CommandLine.arguments.count == 2,
      let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
  exit(64)
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
let supported = try VNRecognizeTextRequest.supportedRecognitionLanguages(for: .accurate, revision: request.revision)
let preferred = ["vi-VN", "en-US"].filter { supported.contains($0) }
if !preferred.isEmpty { request.recognitionLanguages = preferred }
try VNImageRequestHandler(cgImage: image).perform([request])
let strings = request.results?.compactMap { $0.topCandidates(1).first?.string } ?? []
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: strings))
