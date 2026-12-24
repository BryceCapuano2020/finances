import AppKit
import Vision

let path = CommandLine.arguments[1]
let wanted = CommandLine.arguments.dropFirst(2)
guard let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { exit(2) }
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: image).perform([request])
let lines = (request.results ?? []).filter { $0.boundingBox.midY > 0.82 }.compactMap { $0.topCandidates(1).first?.string }
let missing = wanted.filter { !lines.joined(separator: " ").contains($0) }
if !missing.isEmpty {
    print("cut or missing \(missing) in \(path): \(lines)")
    exit(1)
}
