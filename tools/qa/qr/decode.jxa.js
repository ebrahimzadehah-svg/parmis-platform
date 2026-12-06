ObjC.import('CoreImage'); ObjC.import('Foundation');
function run(argv) {
  const out = [];
  for (const p of argv) {
    const img = $.CIImage.imageWithContentsOfURL($.NSURL.fileURLWithPath(p));
    const opts = $.NSDictionary.dictionaryWithObjectForKey($.CIDetectorAccuracyHigh, $.CIDetectorAccuracy);
    const det = $.CIDetector.detectorOfTypeContextOptions($.CIDetectorTypeQRCode, $(), opts);
    const fs = det.featuresInImage(img);
    out.push(p + '\t' + (fs.count > 0 ? ObjC.unwrap(fs.objectAtIndex(0).messageString) : 'NOT READ'));
  }
  return out.join('\n');
}
