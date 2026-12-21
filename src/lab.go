package main

import (
	"net/http"
	"os"
)

func main() { http.ListenAndServeTLS("127.0.0.1:"+os.Args[1], os.Args[2], os.Args[3], nil) }
