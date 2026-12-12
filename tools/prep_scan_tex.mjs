import sharp from 'sharp';
const W=+process.env.W||2048;
const src='../sketchfab-scan/textures/Guan-gong_011M_u1_v1_baseColor.png';
sharp.cache(false);
const img = sharp(src,{limitInputPixels:false}).extract({left:0,top:0,width:8192,height:6144}).resize(W, W*0.75,{kernel:'lanczos3'});
await img.clone().webp({quality:+process.env.Q||88, effort:5}).toFile('tex_crop.webp');
