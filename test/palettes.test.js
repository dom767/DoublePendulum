import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PALETTE, PALETTES, getPalette, setPalette } from '../src/render/palettes.js';
import { angleRGB, writeAnglePixels } from '../src/render/angle-colour.js';

test('all seven palettes are distinct, bounded, periodic and match packed pixels',()=>{
  assert.equal(getPalette(),DEFAULT_PALETTE);
  assert.equal(DEFAULT_PALETTE,3);
  try {
    const signatures=[];
    for(let palette=0;palette<PALETTES.length;palette++) {
      setPalette(palette);
      const signature=[];
      for(const [a,b] of [[0,0],[1,2],[-2,.5],[Math.PI,-Math.PI]]) {
        const rgb=angleRGB(a,b);signature.push(...rgb);
        assert.ok(rgb.every(c=>Number.isInteger(c)&&c>=0&&c<=255));
        assert.deepEqual(angleRGB(a+2*Math.PI,b-2*Math.PI),rgb);
        const states=new Float32Array([a,b,0,0]),pixels=new Uint8ClampedArray(4);
        writeAnglePixels(pixels,states,1);
        assert.deepEqual([...pixels],[...angleRGB(states[0],states[1]),255]);
      }
      signatures.push(signature.join(','));
    }
    assert.equal(new Set(signatures).size,7);
    setPalette(0);
    assert.deepEqual(angleRGB(0,0),[255,159,159]);
  } finally { setPalette(DEFAULT_PALETTE); }
});
