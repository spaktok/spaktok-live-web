import {describe,expect,it} from 'vitest'
import {summarizeFeedRequests} from './feed-fetch-qa'

describe('opt-in feed request QA calculations',()=>{
 it('returns empty summaries before the first request completes',()=>{
  expect(summarizeFeedRequests([])).toEqual({
   initialCount:0,initialP75Ms:null,nextPageCount:0,nextPageP75Ms:null,failureCount:0,
  })
 })

 it('computes separate nearest-rank p75 values for initial and next-page loads',()=>{
  expect(summarizeFeedRequests([
   {kind:'initial',outcome:'success',durationMs:400},
   {kind:'initial',outcome:'success',durationMs:100},
   {kind:'initial',outcome:'success',durationMs:300},
   {kind:'initial',outcome:'success',durationMs:200},
   {kind:'nextPage',outcome:'success',durationMs:650},
   {kind:'nextPage',outcome:'success',durationMs:250},
   {kind:'nextPage',outcome:'failure',durationMs:500},
  ])).toEqual({
   initialCount:4,initialP75Ms:300,nextPageCount:2,nextPageP75Ms:650,failureCount:1,
  })
 })

 it('excludes invalid durations from counts and percentiles',()=>{
  expect(summarizeFeedRequests([
   {kind:'initial',outcome:'success',durationMs:Number.NaN},
   {kind:'initial',outcome:'success',durationMs:-1},
   {kind:'initial',outcome:'success',durationMs:120_001},
   {kind:'initial',outcome:'success',durationMs:500},
  ])).toMatchObject({initialCount:1,initialP75Ms:500})
 })
})
