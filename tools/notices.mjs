// Include the notices in both forms of the browser application.
import {readFile, readdir} from 'node:fs/promises'
import {join} from 'node:path'

const read = file => readFile(file, 'utf8')
export async function notices() {
  const license = await read('LICENSE')
  const parts = [
    'Noteloop\nOriginal study — Amber Skies',
    license, await read('THIRD_PARTY.md'), await read('assets/noto-music-license.txt')
  ]
  const {packages} = JSON.parse(await read('package-lock.json'))
  for (const [dir, meta] of Object.entries(packages)) {
    if (!dir || dir.includes('esbuild') || dir.startsWith('node_modules/@types/')) continue
    const name = dir.slice('node_modules/'.length)
    let files
    try {
      files = await readdir(dir)
    } catch (error) {
      if (error.code === 'ENOENT' && meta.optional) continue
      throw error
    }
    parts.push(name+' '+meta.version+' ('+meta.license+')\n'+meta.resolved)
    // Some published packages embed their license in source or omit the file.
    const texts = files.filter(f => /^(licen[cs]e|notice)(-mit)?(\.txt|\.md)?$/i.test(f))
    for (const f of texts.sort()) parts.push(await read(join(dir,f)))
    if (texts.length) continue
    if (name.startsWith('@tensorflow/')) {
      parts.push('Copyright Google LLC. Apache License 2.0 is included above with Basic Pitch.')
      if (name.endsWith('tfjs-layers')) {
        parts.push(license.replace(/Copyright .+/, 'Copyright 2018 Google LLC'))
      }
    } else if (name==='seedrandom') {
      parts.push((await read(join(dir,'seedrandom.js'))).split('*/')[0].slice(2))
    } else if (name==='tr46') {
      parts.push(license.replace(/Copyright .+/, 'Copyright (c) Sebastian Mayr'))
    } else {
      throw new Error('Include the license for '+name+' in the generated notices.')
    }
  }
  return parts.join('\n\n')
}
