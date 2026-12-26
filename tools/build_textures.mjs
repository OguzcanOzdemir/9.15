// Dokuları KTX2'ye (Basis), modelleri sıkıştırılmış GLB'ye çevirir.
// Kullanım: node tools/build_textures.mjs <sistem-varlıkları> <makehuman/data> <çim-klasörü> <ham-glb-klasörü> [--yalniz-model]
import { mkdir, writeFile, readdir, copyFile } from 'node:fs/promises';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder, quantize, weld, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [AS, MH, GRASS, RAW, FLAG] = process.argv.slice(2);
const OUT = 'public/assets';
await mkdir(OUT, { recursive: true });

const imageDecoder = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};
async function tex(name, src, size, opts = {}) {
  const img = (src instanceof sharp ? src : sharp(src)).resize(size, size, { kernel: 'lanczos3' });
  const png = await img.png().toBuffer();
  const out = await encodeToKTX2(new Uint8Array(png), {
    isUASTC: false, qualityLevel: opts.q ?? 200, compressionLevel: 2, generateMipmap: true,
    isPerceptual: !opts.linear, isSetKTX2SRGBTransferFunc: !opts.linear, isNormalMap: !!opts.normal, imageDecoder,
  });
  await writeFile(`${OUT}/${name}.ktx2`, out);
  console.log(name, (out.length / 1024).toFixed(0) + ' KB');
}

if (FLAG !== '--yalniz-model') {
  const sk = `${AS}/skins/textures/young_`;
  await tex('skin-light1', sk + 'lightskinned_male_diffuse.png', 2048);
  await tex('skin-light2', sk + 'lightskinned_male_diffuse2.png', 2048);
  await tex('skin-dark', sk + 'darkskinned_male_diffuse.png', 2048);
  await tex('eye', `${MH}/eyes/materials/brown_eye.png`, 256);
  for (const h of ['short01', 'short02', 'short04']) await tex(`hair-${h}`, `${AS}/hair/${h}/${h}_diffuse.png`, 1024);
  // Seçilebilen saçlar: oyun bunları boyadığı için renksiz ve aynı parlaklıkta hazırlanır
  for (const [h, f] of [['short03', 'short03'], ['afro01', 'afro'], ['bob02', 'bob02'], ['ponytail01', 'ponytail01']]) {
    const { data, info } = await sharp(`${AS}/hair/${h}/${f}_diffuse.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const lum = (o) => 0.3 * data[o] + 0.59 * data[o + 1] + 0.11 * data[o + 2];
    let sum = 0;
    let n = 0;
    for (let o = 0; o < data.length; o += 4) if (data[o + 3] > 128) (sum += lum(o)), n++;
    for (let o = 0; o < data.length; o += 4) data[o] = data[o + 1] = data[o + 2] = Math.min(255, (lum(o) * 128 * n) / sum);
    await tex(`hair-${h}`, sharp(data, { raw: info }), 512);
  }
  for (const b of ['001', '006']) await tex(`brow-${b}`, `${AS}/eyebrows/eyebrow${b}/eyebrow${b}.png`, 256);
  await tex('grass', `${GRASS}/Grass004/Grass004_1K-JPG_Color.jpg`, 1024);
  await tex('grass-normal', `${GRASS}/Grass004/Grass004_1K-JPG_NormalGL.jpg`, 1024, { linear: true, normal: true });

  // Forma için gölgeleme haritası; kaynak görseldeki alt yazı kapatılır
  const ao = await sharp(`${AS}/clothes/male_casualsuit04/male_casualsuit04_ao.png`).flatten({ background: '#fff' }).resize(1024, 1024)
    .composite([{ input: { create: { width: 240, height: 60, channels: 3, background: '#fff' } }, left: 784, top: 964 }]).grayscale().toBuffer();
  await sharp(ao).webp({ quality: 80 }).toFile(`${OUT}/kit-ao.webp`);
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const f of (await readdir(RAW)).filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(`${RAW}/${f}`);
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.55, error: 0.0012 }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const glb = await io.writeBinary(doc);
  await writeFile(`${OUT}/${f}`, glb);
  const tris = doc.getRoot().listMeshes().map((m) => `${m.getName()}:${m.listPrimitives()[0].getIndices().getCount() / 3}`);
  console.log(f, (glb.length / 1024).toFixed(0) + ' KB', tris.join(' '));
}
await copyFile(`${RAW}/clips.bin`, `${OUT}/clips.bin`);
