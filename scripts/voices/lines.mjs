import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Every line the game can voice, read from the source: residents' own lines
// (voiced by that resident only) and the shared pool anyone may say.
const parse = (file) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const strings = (node) => {
  const out = []
  const walk = (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text)
    else n.forEachChild(walk)
  }
  walk(node)
  return out
}
function arrays(file, names) {
  const found = {}
  parse(file).forEachChild(function walk(n) {
    if (ts.isVariableDeclaration(n) && names.includes(n.name.getText())) found[n.name.getText()] = n.initializer
    else n.forEachChild(walk)
  })
  return found
}

const { people } = arrays('src/actors.ts', ['people'])
const residents = people.elements.map((o) => {
  const prop = (k) => o.properties.find((p) => p.name?.getText() === k)?.initializer
  return { name: prop('name').text, lines: ['lines', 'shouts', 'shop', 'kurs'].flatMap((k) => (prop(k) ? strings(prop(k)) : [])) }
})
const shared = [
  ...Object.values(arrays('src/pedestrians.ts', ['exchanges', 'annoyed'])),
  ...Object.values(arrays('src/speech.ts', ['chat', 'scooterChat'])),
].flatMap(strings)
console.log(JSON.stringify({ residents, shared: [...new Set(shared)] }, null, 1))
