// GramJS only needs util.inspect.custom for pretty-printing TL objects.
module.exports = { inspect: { custom: Symbol.for("nodejs.util.inspect.custom") } };
