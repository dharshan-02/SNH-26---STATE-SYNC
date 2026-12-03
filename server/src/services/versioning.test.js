import test from 'node:test'
import assert from 'node:assert/strict'
import {detectStaleVersion,nextVersion} from './versioning.js'
test('a based snapshot detects a stale remote version',()=>assert.equal(detectStaleVersion(3,4),true))
test('a current base version is accepted',()=>assert.equal(detectStaleVersion(4,4),false))
test('the first snapshot has no conflict',()=>assert.equal(detectStaleVersion(null,null),false))
test('version increments monotonically',()=>assert.equal(nextVersion(4),5))
