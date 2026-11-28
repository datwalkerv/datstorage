// GramJS reads os.type()/release() for the session's device info; we also pass deviceModel explicitly.
module.exports = { type: () => "Browser", release: () => "1.0", hostname: () => "localhost", EOL: "\n" };
