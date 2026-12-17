import { Editor } from './editor'

export const editor = new Editor()

if (import.meta.env.DEV) Object.assign(window, { skica: editor })
