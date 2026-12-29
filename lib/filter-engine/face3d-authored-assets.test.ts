import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {getFaceRealityEffect} from './reality-effect-manifest'
import {PRIVATE_PREVIEW_AUTHORed_3D_FACE_FX} from './photographic-filter-policy'

type Accessor={count:number;type:string;min?:number[];max?:number[]}
type Gltf={
 buffers:{byteLength:number}[]
 meshes:{primitives:{indices:number;attributes:{POSITION:number;NORMAL:number}}[]}[]
 materials:{name?:string}[]
 accessors:Accessor[]
}

function readGlb(uri:string){
 const data=readFileSync(new URL('../../public'+uri,new URL(import.meta.url)))
 expect(data.readUInt32LE(0)).toBe(0x46546c67) // glTF
 expect(data.readUInt32LE(4)).toBe(2)
 expect(data.readUInt32LE(8)).toBe(data.length)
 const jsonLength=data.readUInt32LE(12)
 expect(data.readUInt32LE(16)).toBe(0x4e4f534a) // JSON
 const gltf=JSON.parse(data.subarray(20,20+jsonLength).toString('utf8')) as Gltf
 const binOffset=20+jsonLength
 expect(data.readUInt32LE(binOffset)).toBe(gltf.buffers[0].byteLength)
 expect(data.readUInt32LE(binOffset+4)).toBe(0x004e4942) // BIN\0
 expect(binOffset+8+gltf.buffers[0].byteLength).toBe(data.length)
 return gltf
}

describe('new authored 3D face-filter GLBs',()=>{
 it.each(PRIVATE_PREVIEW_AUTHORed_3D_FACE_FX)(
  '%s is a valid authored GLB bound to a head anchor',id=>{
   const effect=getFaceRealityEffect(id)
   expect(effect).not.toBeNull()
   expect(effect).toMatchObject({
    quality:'authored-glb',tracking:'head-6dof',occlusion:'face-depth',
   })
   expect(effect!.anchor).not.toBeNull()
   expect(effect!.asset).toMatchObject({
    format:'glb',calibration:'screen-y-down',localAnchor:[0,0,0],
   })
   const gltf=readGlb(effect!.asset!.uri)
   expect(gltf.materials.length).toBeGreaterThan(0)
   expect(gltf.meshes.length).toBeGreaterThan(0)
   let triangles=0
   for(const mesh of gltf.meshes){
    for(const primitive of mesh.primitives){
     const position=gltf.accessors[primitive.attributes.POSITION]
     const normal=gltf.accessors[primitive.attributes.NORMAL]
     const indices=gltf.accessors[primitive.indices]
     expect(position.type).toBe('VEC3')
     expect(normal.type).toBe('VEC3')
     expect(normal.count).toBe(position.count)
     expect(position.min).toHaveLength(3)
     expect(position.max).toHaveLength(3)
     expect(indices.count).toBeGreaterThan(0)
     expect(indices.count%3).toBe(0)
     triangles+=indices.count/3
    }
   }
   expect(triangles).toBeGreaterThan(0)
  })
})
