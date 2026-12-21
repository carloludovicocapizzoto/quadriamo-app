// Bubblewrap passa a Jimp solo i buffer delle icone. Riconosciamo il formato
// del nostro manifest senza caricare parser multimediali. Jimp decodifica il PNG.
const pngHeader = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') // firma e IHDR

exports.fromBuffer = async function fromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33 || !buffer.subarray(0, 16).equals(pngHeader)) return
  const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20)
  if (!width || !height || width > 4096 || height > 4096) return
  return { ext: 'png', mime: 'image/png' }
}
