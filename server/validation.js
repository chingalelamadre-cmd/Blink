// Container and dimension checks. Decode/transcode in an isolated service before scaling beyond trusted groups.
function jpegSize(b){
 let i=2
 while(i+9<b.length && i<1024*1024){
  if(b[i++]!==255)return null
  while(b[i]===255)i++
  if(i+8>=b.length)return null
  const marker=b[i++]
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)]
  if(marker===218||marker===217)return null
  const n=b.readUInt16BE(i)
  if(n<2)return null
  i+=n
 }
 return null
}
function webpSize(b){
 if(b.readUInt32LE(4)+8!==b.length)return null
 switch(b.toString('ascii',12,16)){
  case 'VP8X':return [b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1]
  case 'VP8 ':return [b.readUInt16LE(26)&16383,b.readUInt16LE(28)&16383]
  case 'VP8L':{const dim=b.readUInt32LE(21);return [(dim&16383)+1,((dim>>>14)&16383)+1]}
  default:return null
 }
}
export function validate(bytes,mime){
 if(bytes.length<41)return false
 let dimensions
 const head=bytes.subarray(0,Math.min(bytes.length,65536))
 switch(mime){
  case 'image/png':
   if(bytes.subarray(-8).toString('hex')!=='49454e44ae426082'||!bytes.includes('IDAT'))return false
   dimensions=[bytes.readUInt32BE(16),bytes.readUInt32BE(20)];break
  case 'image/jpeg':
   if(bytes.readUInt16BE(bytes.length-2)!==0xffd9)return false
   dimensions=jpegSize(bytes);break
  case 'image/webp':dimensions=webpSize(bytes);break
  case 'audio/webm':case 'video/webm':
   return head.includes('webm')&&(mime==='audio/webm'?head.includes('A_'):head.includes('V_'))
  case 'audio/ogg':return head.includes('OpusHead')||head.includes('vorbis')
  case 'audio/mp4':case 'video/mp4':
   return bytes.readUInt32BE(0)>=12&&bytes.readUInt32BE(0)<=bytes.length&&bytes.includes('moov')&&bytes.includes('mdat')
  default:return false
 }
 return !!dimensions&&dimensions.every(n=>n>0&&n<=8192)&&dimensions[0]*dimensions[1]<=32000000
}
