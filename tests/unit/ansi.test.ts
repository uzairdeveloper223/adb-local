import { describe, expect, it } from 'vitest'
import { parseAnsi, stripAnsi } from '../../src/shared/ansi'

describe('parseAnsi', () => {
  it('parses adb pair --qr SGR white-on-black lines', () => {
    const segments = parseAnsi('\u001b[97;40m██\u001b[0m\nnext')
    expect(segments).toEqual([
      { text: '██', style: { fg: '#ffffff', bg: '#000000' } },
      { text: '\nnext', style: null },
    ])
  })

  it('drops non-SGR escape sequences and carriage returns', () => {
    expect(stripAnsi('\u001b[2K\u001b[Hhello\r\nworld')).toBe('hello\nworld')
  })

  it('keeps an incomplete escape sequence out of the text', () => {
    expect(parseAnsi('abc\u001b[97')).toEqual([{ text: 'abc', style: null }])
  })

  it('resets styles and handles bright colours and 24-bit colours', () => {
    expect(parseAnsi('\u001b[1;31mred\u001b[0m plain\u001b[38;2;1;2;3mrgb')).toEqual([
      { text: 'red', style: { bold: true, fg: '#cd3131' } },
      { text: ' plain', style: null },
      { text: 'rgb', style: { fg: '#010203' } },
    ])
  })
})
