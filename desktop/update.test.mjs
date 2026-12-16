import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {newer,replace} from './mac-update.cjs'

test('Mac only accepts increasing numbered main releases',()=>{
  assert.ok(newer('1.0.8','v1.0.10'))
  for(const tag of ['v1.0.8','v1.0.7','v1.0.9-beta','../9','1.0.9'])assert.equal(newer('1.0.8',tag),false)
})
test('Failed update restores the previous app',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dayline-test-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  const [src,dest,backup]=['next','app','old'].map(name=>path.join(folder,name))
  fs.writeFileSync(dest,'previous')
  assert.throws(()=>replace(src,dest,backup))
  assert.equal(fs.readFileSync(dest,'utf8'),'previous')
  fs.writeFileSync(src,'updated')
  replace(src,dest,backup)
  assert.equal(fs.readFileSync(dest,'utf8'),'updated')
})
