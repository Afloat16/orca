import { describe, expect, it } from 'vitest'
import { readSvgIntrinsicSize } from './svg-document'

describe('SVG root dimensions', () => {
  it('reads attributes after a quoted greater-than sign', () => {
    expect(
      readSvgIntrinsicSize(
        '<svg xmlns="http://www.w3.org/2000/svg" aria-label="A > B" width="640" height="480"></svg>'
      )
    ).toEqual({ width: 640, height: 480 })
    expect(
      readSvgIntrinsicSize('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>')
    ).toEqual({
      width: 640,
      height: 480
    })
  })

  it('does not read dimensions from another attribute value', () => {
    expect(
      readSvgIntrinsicSize(
        '<svg xmlns="http://www.w3.org/2000/svg" aria-label=\'diagram width="1" height="1"\' width="640" height="480"></svg>'
      )
    ).toEqual({ width: 640, height: 480 })
    expect(
      readSvgIntrinsicSize(
        '<svg xmlns="http://www.w3.org/2000/svg" width="2in" viewBox="0 0 4 3"/>'
      )
    ).toEqual({
      width: 192,
      height: 144
    })
  })

  it('ignores root-shaped markup in comments', () => {
    expect(
      readSvgIntrinsicSize(
        '<!-- <svg width="1" height="1"> --><svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"></svg>'
      )
    ).toEqual({ width: 640, height: 480 })
    expect(readSvgIntrinsicSize('<!-- <svg width="1" height="1">')).toBeNull()
  })

  it('ignores root-shaped markup in processing instructions', () => {
    expect(
      readSvgIntrinsicSize(
        '<?xml version="1.0"?><?preview <svg width="1" height="1"> ?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"/>'
      )
    ).toEqual({ width: 640, height: 480 })
    expect(
      readSvgIntrinsicSize(
        '<svg:svg xmlns:svg="http://www.w3.org/2000/svg" width="640" height="480"/>'
      )
    ).toEqual({ width: 640, height: 480 })
  })

  it('skips the document type without reading entity values as markup', () => {
    expect(
      readSvgIntrinsicSize(
        '<!DOCTYPE svg [<!-- ] > --> <!ENTITY sample \'<svg width="1" height="1">\'>]><svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>'
      )
    ).toEqual({ width: 640, height: 480 })
    expect(readSvgIntrinsicSize('<wrapper><svg width="1" height="1"/></wrapper>')).toBeNull()
  })
})
