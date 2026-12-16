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

test('Signal Fire is preserved and each track has two progressively louder, unclipped levels',()=>{
  const read=id=>fs.readFileSync('iPhone/Dayline/Tones/'+id+'.wav')
  assert.equal(createHash('sha256').update(read('Dayline50')).digest('hex'),'9db19fae8f870a7cfc7eb864053a403cca511614f1f517f97428189654c2b622')
  for(const {id} of tracks){
    let energy=0
    for(const suffix of ['','-loud','-max']){
      assert.equal(toneFor(id+suffix).id,id+suffix)
      const wav=read(id+suffix)
      assert.equal(wav.length,read(id).length)
      let sum=0,peak=0
      for(let i=44;i<wav.length;i+=2){
        const v=wav.readInt16LE(i)
        sum+=v*v
        peak=Math.max(peak,Math.abs(v))
      }
      assert.ok(peak<32767&&sum>energy,id+suffix)
      energy=sum
    }
  }
})
