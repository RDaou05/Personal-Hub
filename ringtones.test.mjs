import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import tracks from './iPhone/Dayline/Tones/ringtones.json' with {type:'json'}
import {tonePicker,toneFor} from './public/chimes.mjs'
test('50 distinct bundled mono PCM loops have matched waveform data and fit within 30 seconds',()=>{
  const hashes=new Set()
  assert.equal(tracks.length,50)
  for(const tone of tracks){
    assert.match(tone.id,/^Dayline(0[1-9]|[1-4]\d|50)$/)
    assert.equal(tone.wave.length,96)
    const wav=fs.readFileSync('iPhone/Dayline/Tones/'+tone.id+'.wav')
    assert.equal(wav.toString('ascii',0,4),'RIFF')
    assert.equal(wav.readUInt16LE(20),1)
    assert.equal(wav.readUInt16LE(22),1)
    assert.equal(wav.readUInt32LE(24),22050)
    assert.equal(wav.readUInt16LE(34),16)
    assert.ok(tone.seconds>0&&tone.seconds<30)
    assert.ok(Math.abs((wav.length-44)/44100-tone.seconds)<.001)
    assert.equal(Math.max(...tone.wave),100)
    hashes.add(createHash('sha256').update(wav).digest('hex'))
  }
  assert.equal(hashes.size,50)
  assert.equal(toneFor('../unknown').id,tracks[0].id)
  assert.match(tonePicker('Dayline42'),/value="Dayline42" selected/)
})
