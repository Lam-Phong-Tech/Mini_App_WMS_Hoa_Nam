// Owned cloud empty-login screenshot only. Never exports entered credentials.
import Foundation
import ImageIO
import Vision
import CoreGraphics

guard CommandLine.arguments.count == 3,
      let source=CGImageSourceCreateWithURL(URL(fileURLWithPath:CommandLine.arguments[1]) as CFURL,nil),
      let image=CGImageSourceCreateImageAtIndex(source,0,nil),
      let raw=try? Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[2])),
      let root=(try? JSONSerialization.jsonObject(with:raw)) as? [String:Any],
      let metrics=root["metrics"] as? [String:Any],
      let native=metrics["authFieldRects"] as? [String:Any],
      let window=native["window"] as? [String:Any],
      let width=window["width"] as? NSNumber,
      let fields=native["fields"] as? [[String:Any]],width.doubleValue>0 else {exit(64)}
func number(_ x:Any?) -> CGFloat {(x as? NSNumber).map {CGFloat(truncating:$0)} ?? 0}
func rectangle(_ value:Any?) -> CGRect {
 let d=value as? [String:Any] ?? [:]
 return CGRect(x:number(d["x"]),y:number(d["y"]),width:number(d["width"]),height:number(d["height"]))
}
do {
 let request=VNRecognizeTextRequest();request.recognitionLevel = .accurate
 request.usesLanguageCorrection=false;request.usesCPUOnly=true
 let supported=(try? VNRecognizeTextRequest.supportedRecognitionLanguages(for:.accurate,revision:request.revision)) ?? []
 let preferred=["vi-VN","en-US"].filter {supported.contains($0)};if !preferred.isEmpty {request.recognitionLanguages=preferred}
 try VNImageRequestHandler(cgImage:image).perform([request])
 let scale=CGFloat(image.width)/CGFloat(truncating:width)
 let candidates=(request.results ?? []).compactMap {observation -> (CGRect,String)? in
  guard let candidate=observation.topCandidates(1).first,candidate.confidence>0.2 else {return nil}
  let b=observation.boundingBox
  return (CGRect(x:b.minX*CGFloat(image.width)/scale,y:(1-b.maxY)*CGFloat(image.height)/scale,width:b.width*CGFloat(image.width)/scale,height:b.height*CGFloat(image.height)/scale),candidate.string)
 }
 let measured=fields.map {field -> [String:Any] in
  let frame=rectangle(field["frame"]);let kind=field["kind"] as? String ?? "unknown"
  guard let match=candidates.filter({frame.contains(CGPoint(x:$0.0.midX,y:$0.0.midY)) && $0.0.width>frame.width*0.2}).max(by:{$0.0.width<$1.0.width}) else {return ["kind":kind,"glyphObserved":false,"aligned":false]}
  let glyph=match.0
  let words=match.1.folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"vi_VN")).lowercased().replacingOccurrences(of:"[^a-z0-9]",with:"",options:.regularExpression)
  let fullPlaceholder=words.contains(kind=="email" ? "nhapemail":"nhapmatkhau")
  let notClipped=glyph.height>=number(field["fontSize"])*0.8
  let delta=glyph.midY-frame.midY
  return ["kind":kind,"glyphObserved":true,"fieldMidY":Double(frame.midY),"glyphMidY":Double(glyph.midY),"glyphHeightPoints":Double(glyph.height),"deltaPoints":(Double(delta)*1000).rounded()/1000,"aligned":abs(delta)<=2.0,"fullPlaceholderObserved":fullPlaceholder,"notVerticallyClipped":notClipped]
 }
 let result:[String:Any]=["available":true,"method":"VISION_GLYPH_BOX_VERSUS_NATIVE_TEXTFIELD_FRAME","scale":Double(scale),"fields":measured,"enteredValuesExported":false]
 FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result))
}catch{
 let e=error as NSError
 FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:["available":false,"errorDomain":e.domain,"errorCode":e.code]))
}
