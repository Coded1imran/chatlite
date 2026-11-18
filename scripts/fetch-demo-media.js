// Downloads a few small sample videos once, for demo posts.
// Run: node scripts/fetch-demo-media.js
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'public', 'demo-media');
fs.mkdirSync(DIR, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

// Each demo video is tried from several sources until one works.
const VIDEOS = [
  ['big-buck-bunny-1mb.mp4', [
    'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4',
    'https://www.w3schools.com/html/mov_bbb.mp4',
  ]],
  ['flower.mp4', [
    'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    'https://mdn.github.io/shared-assets/videos/flower.mp4',
  ]],
  ['sample-5s.mp4', [
    'https://samplelib.com/lib/preview/mp4/sample-5s.mp4',
    'https://filesamples.com/samples/video/mp4/sample_640x360.mp4',
  ]],
  ['sample-10s.mp4', [
    'https://samplelib.com/lib/preview/mp4/sample-10s.mp4',
  ]],
  ['sintel-trailer.mp4', [
    'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/sintel.mp4',
    'https://mdn.github.io/shared-assets/videos/friday.mp4',
  ]],
];

function tryUrl(url, dest) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': UA } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return tryUrl(res.headers.location, dest).then(resolve);
      }
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(dest)));
      file.on('error', () => { file.close(); try { fs.unlinkSync(dest); } catch {} resolve(null); });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(60000, () => { req.destroy(); resolve(null); });
  });
}

(async () => {
  for (const [name, sources] of VIDEOS) {
    const dest = path.join(DIR, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 100000) {
      console.log(`skip ${name}`);
      continue;
    }
    let done = false;
    for (const url of sources) {
      const ok = await tryUrl(url, dest);
      if (ok) {
        done = true;
        console.log(`ok   ${name} (${(fs.statSync(dest).size / 1048576).toFixed(1)} MB)`);
        break;
      }
    }
    if (!done) console.log(`FAIL ${name} (all sources unreachable)`);
  }
})();
