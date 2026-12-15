import * as tf from '@tensorflow/tfjs'
import '@tensorflow/tfjs-backend-wasm'
import {readFile} from 'node:fs/promises'
import {infer} from '../src/inference.js'

export async function recognizer() {
  const root = new URL('../node_modules/@spotify/basic-pitch/model/', import.meta.url)
  const {modelTopology, weightsManifest} = JSON.parse(await readFile(new URL('model.json', root)))
  await tf.setBackend('wasm')
  const data = await readFile(new URL(weightsManifest[0].paths[0], root))
  const model = await tf.loadGraphModel(tf.io.fromMemory({
    modelTopology, weightSpecs: weightsManifest[0].weights,
    weightData: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  }))
  return {analyze: audio => infer(model, audio), dispose: () => model.dispose()}
}
