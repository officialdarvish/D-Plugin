"""Offline handshake checks with optional real Linux clients in a private folder."""
import argparse
import json
from pathlib import Path
import os
import socket
import struct
import subprocess
import tempfile

def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]

def exchange(action, **kwargs):
    data = json.dumps(dict(id=1, action=action, **kwargs)).encode()
    host.stdin.write(struct.pack("<I", len(data)) + data)
    host.stdin.flush()
    n, = struct.unpack("<I", host.stdout.read(4))
    return json.loads(host.stdout.read(n))

def check(response):
    assert "port" in response, response
    with socket.create_connection(("127.0.0.1", response["port"]), timeout=2) as c:
        c.sendall(bytes([5, 1, 0]))
        assert c.recv(2, socket.MSG_WAITALL) == bytes([5, 0])
    assert exchange("status")["running"]
    assert exchange("stop")["ok"]
    assert not exchange("status")["running"]

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("engine_dir", type=Path)
args = parser.parse_args()
samples = {
    "sing-box": dict(type="socks", server="127.0.0.1", server_port=19990),
    "mihomo": dict(type="socks5", server="127.0.0.1", port=19990),
    "naive": dict(listen=f"socks://127.0.0.1:{port()}", proxy="https://test:example@127.0.0.1:19990"),
    "brook": dict(link="brook://server?server=127.0.0.1%3A19990&password=test-example"),
    "juicity": dict(listen=f"127.0.0.1:{port()}",server="127.0.0.1:19990",
                    uuid="30303030-1010-4190-8181-111111111111",password="test-example",sni="example.invalid",allow_insecure=False),
    "mieru": dict(profiles=[dict(profileName="sample",user=dict(name="offline",password="test-example"),
                      servers=[dict(ipAddress="127.0.0.1",portBindings=[dict(port=19990,protocol="TCP")])])],
                  activeProfile="sample",socks5ListenLAN=False,rpcPort=port(),socks5Port=port())
}
with tempfile.TemporaryDirectory() as tmp:
    for key, sample in samples.items():
        dest = Path(tmp)/"DPlugin"/"profiles"/key
        dest.mkdir(parents=True)
        (dest/"test.json").write_text(json.dumps(sample))
    env = dict(os.environ, XDG_CACHE_HOME=tmp, HOME=tmp)
    with subprocess.Popen([args.engine_dir/"bridge", "chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/"],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env) as host:
        try:
            assert exchange("status")["localProfiles"]
            check(exchange("start", line="socks5://127.0.0.1:19990"))
            print("Xray OK", flush=True)
            rows = exchange("cores")["cores"]
            for key in samples:
                if not rows[key]["installed"]:
                    print("Unavailable", key)
                    continue
                print("Checking", key, flush=True)
                check(exchange("startProfile", engine=key, profile="test"))
            print("Handshake and stop checks passed.")
        finally:
            host.stdin.close()
            host.wait(timeout=6)
