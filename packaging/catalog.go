// Package packaging embeds the vetted download catalog in the Portable updater.
package packaging

import _ "embed"

//go:embed cores/downloads.json
var Catalog []byte
