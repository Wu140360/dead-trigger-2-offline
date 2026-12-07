// 纯函数：把 MP4(mp42) 容器里的 AAC 轨道拆出来，拼成一段 ADTS 流。
// 不碰网络、不碰 DOM、不持有状态，便于单独测试。
//
// 输入 ArrayBuffer → 输出 { adts, asc, objectType, sampleRateIndex, channels, frames }
// 解析失败返回 null。
(function () {
  'use strict';

  function u32(b, p) {
    return ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
  }
  function fourcc(b, p) {
    return String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
  }

  // 遍历 [start,end) 内的 box，返回 {type, body, start, end}
  function boxes(b, start, end) {
    var out = [], p = start;
    while (p + 8 <= end) {
      var size = u32(b, p), type = fourcc(b, p + 4), hdr = 8;
      if (size === 1) {                       // 64 位长度
        size = u32(b, p + 8) * 4294967296 + u32(b, p + 12);
        hdr = 16;
      } else if (size === 0) {                // 延伸到父结束
        size = end - p;
      }
      if (size < hdr || p + size > end) break;
      out.push({ type: type, body: p + hdr, start: p, end: p + size });
      p += size;
    }
    return out;
  }
  function child(b, box, type) {
    var list = boxes(b, box.body, box.end);
    for (var i = 0; i < list.length; i++) if (list[i].type === type) return list[i];
    return null;
  }
  function descend(b, root, names) {
    var cur = root;
    for (var i = 0; i < names.length && cur; i++) cur = child(b, cur, names[i]);
    return cur;
  }
  function find(b, list, type) {
    for (var i = 0; i < list.length; i++) if (list[i].type === type) return list[i];
    return null;
  }

  // 描述符：tag + 变长长度
  function readDesc(b, p) {
    var tag = b[p++], len = 0, c;
    do { c = b[p++]; len = (len << 7) | (c & 0x7f); } while (c & 0x80);
    return { tag: tag, body: p, len: len, end: p + len, next: p + len };
  }

  // stsd → mp4a → esds → DecoderSpecificInfo(AudioSpecificConfig)
  function readAsc(b, stsd) {
    var entry = stsd.body + 8;                         // fullbox(4) + entry_count(4)
    if (fourcc(b, entry + 4) !== 'mp4a') return null;
    var end = entry + u32(b, entry);
    // mp4a 固定头 36 字节（含 8 字节 box 头），之后是子 box
    var p = entry + 36;
    while (p + 8 <= end) {
      var size = u32(b, p), type = fourcc(b, p + 4);
      if (type === 'esds') {
        var q = p + 12;                                // fullbox(4) + size(4) + type(4)
        var es = readDesc(b, q);                       // ES_Descriptor
        var flags = b[es.body + 2], k = es.body + 3;   // ES_ID(2) + flags(1)
        if (flags & 0x80) k += 2;                      // streamDependenceFlag
        if (flags & 0x40) k += 1 + b[k];               // URL_flag
        if (flags & 0x20) k += 2;                      // OCRstreamFlag
        var dc = readDesc(b, k);                       // DecoderConfigDescriptor
        var dsi = readDesc(b, dc.body + 13);           // 跳过 objectType..avgBitrate
        if (dsi.tag === 0x05) return b.slice(dsi.body, dsi.end);
        return null;
      }
      if (size < 8) break;
      p += size;
    }
    return null;
  }

  // 采样表 → 逐帧 {offset,size}
  function readFrames(b, stbl) {
    var stsz = child(b, stbl, 'stsz');
    var stsc = child(b, stbl, 'stsc');
    var stco = child(b, stbl, 'stco') || child(b, stbl, 'co64');
    if (!stsz || !stsc || !stco) return null;

    var fixed = u32(b, stsz.body + 4), count = u32(b, stsz.body + 8);
    var sizes = new Array(count);
    for (var i = 0; i < count; i++) sizes[i] = fixed || u32(b, stsz.body + 12 + i * 4);

    var chunks = u32(b, stco.body + 4);
    var scCount = u32(b, stsc.body + 4);
    var sc = [];
    for (var m = 0; m < scCount; m++) {
      sc.push({ first: u32(b, stsc.body + 8 + m * 12), per: u32(b, stsc.body + 12 + m * 12) });
    }

    var frames = [], si = 0;
    for (var ci = 1; ci <= chunks && si < count; ci++) {
      var per = 1;
      for (var e = 0; e < sc.length; e++) if (sc[e].first <= ci) per = sc[e].per;
      var off = u32(b, stco.body + 8 + (ci - 1) * 4);
      for (var j = 0; j < per && si < count; j++) {
        frames.push({ offset: off, size: sizes[si] });
        off += sizes[si];
        si++;
      }
    }
    return frames;
  }

  // ASC 前 2 字节 → ADTS 头需要的三个参数
  function adtsParams(asc) {
    return {
      objectType: (asc[0] >> 3) & 0x1f,
      sampleRateIndex: ((asc[0] & 0x07) << 1) | (asc[1] >> 7),
      channels: (asc[1] >> 3) & 0x0f,
    };
  }

  // 每帧前面加 7 字节 ADTS 头
  function buildAdts(bytes, frames, p) {
    var total = 0;
    for (var i = 0; i < frames.length; i++) total += 7 + frames[i].size;
    var out = new Uint8Array(total), o = 0;
    var profile = (p.objectType - 1) & 0x03;
    for (var k = 0; k < frames.length; k++) {
      var f = frames[k], len = 7 + f.size;
      out[o++] = 0xFF;
      out[o++] = 0xF1;                                  // MPEG-4, layer 0, 无 CRC
      out[o++] = (profile << 6) | ((p.sampleRateIndex & 0x0F) << 2) | ((p.channels >> 2) & 0x01);
      out[o++] = ((p.channels & 0x03) << 6) | ((len >> 11) & 0x03);
      out[o++] = (len >> 3) & 0xFF;
      out[o++] = ((len & 0x07) << 5) | 0x1F;
      out[o++] = 0xFC;                                  // buffer fullness 末尾 + 单块
      out.set(bytes.subarray(f.offset, f.offset + f.size), o);
      o += f.size;
    }
    return out;
  }

  function demux(arrayBuffer) {
    var b = new Uint8Array(arrayBuffer);
    var top = boxes(b, 0, b.length);
    if (!find(b, top, 'ftyp')) return null;
    var moov = find(b, top, 'moov');
    if (!moov) return null;
    var stbl = descend(b, moov, ['trak', 'mdia', 'minf', 'stbl']);
    if (!stbl) return null;
    var stsd = child(b, stbl, 'stsd');
    if (!stsd) return null;

    var asc = readAsc(b, stsd);
    if (!asc) return null;
    var frames = readFrames(b, stbl);
    if (!frames || !frames.length) return null;

    var p = adtsParams(asc);
    return {
      asc: asc,
      adts: buildAdts(b, frames, p),
      objectType: p.objectType,
      sampleRateIndex: p.sampleRateIndex,
      channels: p.channels,
      frames: frames.length,
    };
  }

  window.Mp4Aac = { demux: demux };
})();
