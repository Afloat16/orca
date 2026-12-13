"""Read-only PTY behavior probe for #60897; no production result is asserted."""
import json
import os
import queue
import struct
import subprocess
import sys
import threading
import time


class Host:
    def __init__(self, executable):
        self.process = subprocess.Popen(
            [executable, '--pty-bridge'],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        )
        self.events = queue.Queue()
        self.output = {}
        self.exits = {}
        self.next_id = 1
        self.errors = []
        threading.Thread(target=self.read, daemon=True).start()
        threading.Thread(target=self.read_errors, daemon=True).start()

    def read_errors(self):
        for line in iter(self.process.stderr.readline, b''):
            self.errors.append(line.decode(errors='replace'))

    def read_exact(self, size):
        result = b''
        while len(result) < size:
            part = self.process.stdout.read(size - len(result))
            if not part:
                raise EOFError('host output ended')
            result += part
        return result

    def read(self):
        try:
            while True:
                size, kind = struct.unpack('>IB', self.read_exact(5))
                payload = self.read_exact(size)
                self.events.put((kind, payload))
        except Exception as error:
            self.events.put(('error', str(error)))

    def frame(self, kind, data):
        self.process.stdin.write(struct.pack('>IB', len(data), kind) + data)
        self.process.stdin.flush()

    def step(self, timeout):
        try:
            kind, payload = self.events.get(timeout=max(timeout, 0.001))
        except queue.Empty:
            return None
        if kind == 0x82:
            pty_id, _ = struct.unpack('>Ii', payload[:8])
            self.output[pty_id] = self.output.get(pty_id, b'') + payload[8:]
        elif kind == 0x81:
            data = json.loads(payload)
            if data.get('event') == 'exit':
                self.exits[data['ptyId']] = data['exitCode']
            return data
        elif kind == 'error':
            raise RuntimeError(payload)
        return None

    def call(self, **command):
        request_id = self.next_id
        self.next_id += 1
        self.frame(0x01, json.dumps(dict(id=request_id, **command)).encode())
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            data = self.step(deadline - time.monotonic())
            if data and data.get('id') == request_id:
                if not data.get('ok'):
                    raise RuntimeError(data)
                return data
        raise TimeoutError(command)

    def write(self, pty_id, data):
        self.frame(0x02, struct.pack('>I', pty_id) + data)

    def wait(self, pty_id, needle=None, timeout=8):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if pty_id in self.exits:
                return False
            if needle is not None and needle in self.output.get(pty_id, b''):
                return True
            self.step(min(deadline - time.monotonic(), 0.05))
        return False

    def close(self):
        try:
            self.call(op='shutdown')
        except Exception:
            pass
        self.process.stdin.close()
        try:
            self.process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()


def trial(executable, trial_id, delay, variant):
    host = Host(executable)
    try:
        started = time.monotonic()
        host.call(op='spawn', ptyId=1, file='powershell.exe',
                  args=['-NoLogo', '-NoProfile'], cols=80, rows=24)
        spawn_ms = round((time.monotonic() - started) * 1000, 1)
        if delay == 'first-output':
            deadline = time.monotonic() + 15
            while not host.output.get(1) and 1 not in host.exits and time.monotonic() < deadline:
                host.step(0.05)
        elif delay is None:
            host.wait(1, b'PS ', 15)
        else:
            time.sleep(delay)
        before = len(host.output.get(1, b''))
        host.write(1, b'\x03')
        host.wait(1, timeout=2)
        if 1 not in host.exits:
            host.write(1, b"[Console]::WriteLine('PROBE'+'-ALIVE')\r")
            alive = host.wait(1, b'PROBE-ALIVE', timeout=15)
        else:
            alive = False
        print(json.dumps(dict(variant=variant, trial=trial_id, delay_ms=delay if delay is None or isinstance(delay, str) else delay*1000,
            spawn_ms=spawn_ms, bytes_before=before, alive=alive,
            exit=host.exits.get(1), bytes=len(host.output.get(1,b'')),
            tail=host.output.get(1,b'')[-200:].decode(errors='replace'))), flush=True)
    finally:
        host.close()


def command_interrupt(executable, variant):
    host = Host(executable)
    try:
        host.call(op='spawn', ptyId=1, file='ping.exe',
                  args=['-n', '60', '127.0.0.1'], cols=80, rows=24)
        started = host.wait(1, b'127.0.0.1', 10)
        host.write(1, b'\x03')
        host.wait(1, timeout=4)
        print(json.dumps(dict(variant=variant, trial='ready-ping', started=started,
            interrupted=1 in host.exits, exit=host.exits.get(1))), flush=True)
    finally:
        host.close()


if __name__ == '__main__':
    executable, variant = sys.argv[1:]
    for trial_id, delay in enumerate([0, 'first-output', 'first-output', 'first-output', None]):
        trial(executable, trial_id, delay, variant)
    command_interrupt(executable, variant)
