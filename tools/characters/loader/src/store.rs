//! Texture stores (.ttpf): adds images to a copy of one, their stored chunks as they are. A port of
//! tools/characters/store.py. A store is RDS5, n words of chunks (word 0 = where the index is, the last one =
//! the end), then the ETPF index (vicerpf docs/FORMAT.md).
use crate::psin::{r32, r64};
use anyhow::{ensure, Context, Result};
use std::collections::BTreeMap;

/// One image as a store holds it: its description, and its chunks with offsets from the image's start.
pub struct Image {
    pub desc: [u32; 4],
    pub pages: u64,
    pub chunks: Vec<[u64; 4]>, // page, offset, codec, padding
    pub data: Vec<u8>,
}
impl Image {
    /// As a .character file holds it: IMG1, the 4 numbers, pages, chunks, 0, the chunks (4 numbers each), the data.
    pub fn parse(b: &[u8]) -> Result<Image> {
        ensure!(b.len() >= 32 && b.starts_with(b"IMG1"), "its image isn't readable");
        let desc = [r32(b, 4)?, r32(b, 8)?, r32(b, 12)?, r32(b, 16)?];
        let (pages, n) = (r32(b, 20)? as u64, r32(b, 24)? as usize);
        ensure!(n > 0 && n < 4096 && b.len() >= 32 + 32 * n, "its image is cut short");
        let mut chunks = Vec::new();
        for i in 0..n {
            let mut c = [0u64; 4];
            for (j, v) in c.iter_mut().enumerate() { *v = r64(b, 32 + 32 * i + 8 * j)? }
            chunks.push(c);
        }
        let data = b[32 + 32 * n..].to_vec();
        let rising = chunks.windows(2).all(|w| w[0][0] < w[1][0] && w[0][1] < w[1][1]);
        let last = chunks[n - 1];
        ensure!(rising && chunks[0][0] == 0 && chunks[0][1] == 0 && last[0] < pages && last[1] < data.len() as u64 && pages < 1 << 16
            && data.len() % 256 == 0 && chunks.iter().all(|c| c[1] % 256 == 0 && c[2] < 16 && c[3] < 4096), "its image has an unexpected layout");
        Ok(Image { desc, pages, chunks, data })
    }
}

fn page(w: u64) -> u64 { w >> 30 & 0x3FFFFF }
fn off(w: u64) -> u64 { (w & 0xFFFFFF) << 8 }

/// The names of the images in a store.
pub fn names(b: &[u8]) -> Result<Vec<u64>> { Ok(read(b)?.1.into_keys().collect()) }

type Index = (Vec<u64>, BTreeMap<u64, [u32; 4]>, Vec<u8>, [u8; 8]);
fn read(b: &[u8]) -> Result<Index> {
    ensure!(b.starts_with(b"RDS5"), "the texture store isn't readable");
    let n = r32(b, 4)? as usize;
    ensure!(n >= 3 && 16 + 8 * n <= b.len(), "the texture store is cut short");
    let words = (0..n).map(|i| r64(b, 16 + 8 * i)).collect::<Result<Vec<_>>>()?;
    let at = (words[0] & 0xFFFF_FFFF) as usize * 256;
    ensure!(b.get(at..at + 4) == Some(b"ETPF"), "the texture store has no index");
    let (t, after) = (r32(b, at + 8)? as usize, r32(b, at + 12)? as usize);
    let (d, k) = (at + 16, at + 16 + 16 * t);
    let mut out = BTreeMap::new();
    for i in 0..t {
        let o = d + 16 * i;
        out.insert(r64(b, k + 8 * i)?, [r32(b, o)?, r32(b, o + 4)?, r32(b, o + 8)?, r32(b, o + 12)?]);
    }
    ensure!(out.len() == t, "the texture store names an image twice");
    let rest = b.get(k + 8 * t..k + 8 * t + after).context("the texture store is cut short")?.to_vec();
    Ok((words, out, rest, b[at..at + 8].try_into().unwrap()))
}

pub fn grow(b: &[u8], adds: &[(u64, &Image)]) -> Result<Vec<u8>> {
    let (w, mut tex, after, magic) = read(b)?;
    let last = w[w.len() - 1];
    let a = off(w[1]);
    let mut data = b.get(a as usize..off(last) as usize).context("the texture store is cut short")?.to_vec();
    let mut chunks: Vec<[u64; 4]> = w[1..w.len() - 1].iter().map(|&x| [page(x), off(x) - a, x >> 26 & 15, x >> 52]).collect();
    let mut end = page(last);
    for (name, im) in adds {
        ensure!(data.len() % 256 == 0 && !tex.contains_key(name), "an image's name is taken");
        tex.insert(*name, [im.desc[0], im.desc[1], im.desc[2] & !0x1FFFFF | end as u32, im.desc[3]]);
        chunks.extend(im.chunks.iter().map(|c| [end + c[0], data.len() as u64 + c[1], c[2], c[3]]));
        data.extend(&im.data);
        end += im.pages;
        ensure!(end < 1 << 21, "too many images: the game's store has no room for more");
    }
    ensure!(tex.len() < 65535, "too many images");
    let (n, t) = (chunks.len() + 2, tex.len());
    let index = (16 + 8 * n as u64 + 255) & !255;
    let size = 16 + 24 * t as u64 + after.len() as u64;
    let first = index + ((size + 4095) & !4095);
    ensure!(first + (data.len() as u64) < 1 << 32, "too many images: they come to over 4 GB");
    let word = |p: u64, o: u64, c: u64, pad: u64| pad << 52 | p << 30 | c << 26 | o >> 8;
    let mut words = vec![index >> 8 | w[0] & !0xFFFF_FFFF];
    words.extend(chunks.iter().map(|c| word(c[0], first + c[1], c[2], c[3])));
    let z = chunks[chunks.len() - 1];
    words.push(word(end, first + data.len() as u64, z[2], z[3]));
    ensure!(words[1..].windows(2).all(|p| page(p[0]) < page(p[1]) && off(p[0]) < off(p[1])), "the texture store came out wrong");
    let mut out = b"RDS5".to_vec();
    out.extend((n as u32).to_le_bytes());
    out.extend((r64(b, 8)? & !((1 << 40) - 1) | end << 12).to_le_bytes());
    words.iter().for_each(|x| out.extend(x.to_le_bytes()));
    out.resize(index as usize, 0);
    out.extend(magic);
    out.extend((t as u32).to_le_bytes());
    out.extend((after.len() as u32).to_le_bytes());
    for d in tex.values() { d.iter().for_each(|x| out.extend(x.to_le_bytes())) }
    tex.keys().for_each(|k| out.extend(k.to_le_bytes()));
    out.extend(&after);
    out.resize(first as usize, 0);
    out.extend(&data);
    Ok(out)
}
