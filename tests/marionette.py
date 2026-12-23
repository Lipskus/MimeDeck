import json
import socket

class Marionette:
    def __init__(self, port=28289):
        self.socket = socket.create_connection(("127.0.0.1", port), timeout=45)
        self.stream = self.socket.makefile("rb")
        self.sequence = 0
        self.read()
        self.send("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {}}})

    def read(self):
        length = b""
        while (item := self.stream.read(1)) != b":":
            if not item:
                raise EOFError("Marionette closed")
            length += item
        return json.loads(self.stream.read(int(length)))

    def send(self, command, params=None):
        self.sequence += 1
        data = json.dumps([0, self.sequence, command, params or {}]).encode()
        self.socket.sendall(str(len(data)).encode() + b":" + data)
        _, seq, error, result = self.read()
        assert seq == self.sequence
        if error:
            raise RuntimeError(error)
        return result

    def execute(self, script, *args, async_=False):
        return self.send("WebDriver:ExecuteAsyncScript" if async_ else "WebDriver:ExecuteScript",
                         {"script": script, "args": list(args), "newSandbox": True, "sandbox": "default"})["value"]
