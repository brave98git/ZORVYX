import { animateCharacterGlb, createCharacterGlbInstance, disposeCharacterGlbInstance } from './character-glb'
import type * as T from 'three'

export const createKrotharInstance = () => createCharacterGlbInstance(0)
export const animateKrothar = (root: T.Group) => animateCharacterGlb(root, true)
export const disposeKrotharInstance = disposeCharacterGlbInstance
