import Foundation
import PDFKit
import AppKit
import Vision

struct OCRLine: Codable {
    let text: String
    let confidence: Float
    let x: Double
    let y: Double
    let width: Double
    let height: Double
}
struct OCRPage: Codable {
    let pdf_page: Int
    let pdf_width: Double
    let pdf_height: Double
    let render_width: Int
    let render_height: Int
    let lines: [OCRLine]
}

let args = CommandLine.arguments
if args.count < 4 {
    fputs("usage: extract pdf output_dir page-list|all [width]\n", stderr)
    exit(1)
}
let pdfURL = URL(fileURLWithPath: args[1])
guard let document = PDFDocument(url: pdfURL) else { fatalError("Cannot open PDF") }
let outputURL = URL(fileURLWithPath: args[2], isDirectory: true)
try FileManager.default.createDirectory(at: outputURL, withIntermediateDirectories: true)
let pageNumbers = args[3] == "all" ? Array(1...document.pageCount) : args[3].split(separator: ",").map { Int($0)! }
let targetWidth = args.count > 4 ? Double(args[4])! : 2400.0
let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
print("PDF pages: \(document.pageCount)")
for pageNumber in pageNumbers {
    let stem = String(format: "page-%03d", pageNumber)
    if FileManager.default.fileExists(atPath: outputURL.appendingPathComponent(stem + ".json").path) {
        continue
    }
    autoreleasepool {
        guard let page = document.page(at: pageNumber - 1) else { fatalError("No page \(pageNumber)") }
        let bounds = page.bounds(for: .mediaBox)
        let scale = targetWidth / bounds.width
        let width = Int((bounds.width * scale).rounded())
        let height = Int((bounds.height * scale).rounded())
        guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { fatalError("No context") }
        context.setFillColor(CGColor(gray: 1, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.scaleBy(x: scale, y: scale)
        context.translateBy(x: -bounds.minX, y: -bounds.minY)
        page.draw(with: .mediaBox, to: context)
        guard let image = context.makeImage() else { fatalError("No image") }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["ja-JP", "zh-Hans", "en-US"]
        request.usesLanguageCorrection = true
        do {
            try VNImageRequestHandler(cgImage: image).perform([request])
            let lines = (request.results ?? []).compactMap { observation -> OCRLine? in
                guard let best = observation.topCandidates(1).first else { return nil }
                let b = observation.boundingBox
                return OCRLine(text: best.string, confidence: best.confidence, x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height)
            }.sorted { a, b in abs(a.y - b.y) < min(a.height, b.height) * 0.5 ? a.x < b.x : a.y < b.y }
            let record = OCRPage(pdf_page: pageNumber, pdf_width: bounds.width, pdf_height: bounds.height, render_width: width, render_height: height, lines: lines)
            try encoder.encode(record).write(to: outputURL.appendingPathComponent(stem + ".json"))
            let bitmap = NSBitmapImageRep(cgImage: image)
            guard let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.93]) else { fatalError("No JPEG") }
            try jpeg.write(to: outputURL.appendingPathComponent(stem + ".jpg"))
            print("page \(pageNumber): \(width)x\(height), \(lines.count) lines")
        } catch {
            fputs("page \(pageNumber) failed: \(error)\n", stderr)
            exit(2)
        }
    }
}
