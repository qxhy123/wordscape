import Foundation
import AppKit
import Vision
struct Line:Codable {let text:String;let confidence:Float;let x:Double;let y:Double;let width:Double;let height:Double}
struct Page:Codable {let pdf_page:Int;let pdf_width:Double;let pdf_height:Double;let render_width:Int;let render_height:Int;let lines:[Line]}
let args=CommandLine.arguments
let input=URL(fileURLWithPath:args[1]),out=URL(fileURLWithPath:args[2]);try! FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
for base in args[3].split(separator:",") {
 autoreleasepool {
 let stem=String(format:"page-%03d",Int(base)!)
 let old=try! JSONDecoder().decode(Page.self,from:Data(contentsOf:input.appendingPathComponent(stem+".json")))
 let im=NSImage(contentsOf:input.appendingPathComponent(stem+".jpg"))!.cgImage(forProposedRect:nil,context:nil,hints:nil)!
 let w=im.width,h=im.height
 let c=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
 c.draw(im,in:CGRect(x:0,y:0,width:w,height:h));c.setFillColor(CGColor(gray:1,alpha:1))
 for l in old.lines {
  if l.height < 0.014 {c.fill(CGRect(x:l.x*Double(w)-2,y:(1-l.y-l.height)*Double(h)-2,width:l.width*Double(w)+4,height:l.height*Double(h)+4))}
  else if l.height > 0.026 && l.height < 0.055 && l.y > 0.13 && l.y < 0.88 {
   let chop=l.height-0.023
   c.fill(CGRect(x:l.x*Double(w)-2,y:(1-l.y-chop)*Double(h),width:l.width*Double(w)+4,height:chop*Double(h)+2))
  }
 }
 let image=c.makeImage()!
 let req=VNRecognizeTextRequest();req.recognitionLevel = .accurate;req.recognitionLanguages=["ja-JP"];req.usesLanguageCorrection=true
 try! VNImageRequestHandler(cgImage:image).perform([req])
 let lines=(req.results ?? []).compactMap { o->Line? in guard let b=o.topCandidates(1).first else{return nil};let r=o.boundingBox;return Line(text:b.string,confidence:b.confidence,x:r.minX,y:1-r.maxY,width:r.width,height:r.height)}.sorted {$0.y < $1.y}
 let page=Page(pdf_page:old.pdf_page,pdf_width:old.pdf_width,pdf_height:old.pdf_height,render_width:w,render_height:h,lines:lines)
 let en=JSONEncoder();en.outputFormatting=[.prettyPrinted,.sortedKeys,.withoutEscapingSlashes];try! en.encode(page).write(to:out.appendingPathComponent(stem+".json"))
 let bit=NSBitmapImageRep(cgImage:image);try! bit.representation(using:.jpeg,properties:[.compressionFactor:0.94])!.write(to:out.appendingPathComponent(stem+".jpg"))
 print(stem)
 }
}
