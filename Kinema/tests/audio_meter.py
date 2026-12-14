"""Read-only Windows audio meters for this test's own Edge processes.

No microphone/loopback recording, level changes, or other applications' meters.
The explicit test option can temporarily unmute and then restore master mute.
Interfaces: Microsoft IAudioSessionManager2 / IAudioSessionControl2 /
IAudioMeterInformation / ISimpleAudioVolume / IAudioEndpointVolume.
"""
import ctypes as C
from uuid import UUID
import psutil


class GUID(C.Structure):
    _fields_ = [("data", C.c_ubyte * 16)]

    def __init__(self, value):
        super().__init__()
        C.memmove(C.byref(self), UUID(value).bytes_le, 16)


PTR = C.c_void_p
OUT = C.POINTER(PTR)
ole = C.OleDLL("ole32")
ole.CoInitializeEx.argtypes = [PTR, C.c_uint]
ole.CoCreateInstance.argtypes = [C.POINTER(GUID), PTR, C.c_uint, C.POINTER(GUID), OUT]


def call(pointer, index, types=(), args=()):
    table = C.cast(pointer, C.POINTER(C.POINTER(PTR))).contents
    method = C.WINFUNCTYPE(C.c_long, PTR, *types)(table[index])
    code = method(pointer, *args)
    if code < 0:
        raise OSError(f"Core Audio HRESULT {code & 0xffffffff:08x}, method {index}")
    return code


def release(pointer):
    if pointer:
        call(pointer, 2)


def query(pointer, iid):
    out = PTR()
    call(pointer, 0, (C.POINTER(GUID), OUT), (C.byref(GUID(iid)), C.byref(out)))
    return out


class OwnedAudioMeter:
    def __init__(self):
        ole.CoInitializeEx(None, 0)
        enum = PTR()
        ole.CoCreateInstance(C.byref(GUID("bcde0395-e52f-467c-8e3d-c4579291692e")), None, 23,
                             C.byref(GUID("a95664d2-9614-4f35-a746-de8db63617e6")), C.byref(enum))
        device = PTR()
        call(enum, 4, (C.c_int, C.c_int, OUT), (0, 1, C.byref(device)))
        self.manager, self.endpoint = PTR(), PTR()
        for iid, target in [
            ("77aa99a0-1bd6-484f-8bc7-2c654c9a9b6f", self.manager),
            ("5cdf2c82-841e-4546-9722-0cf74078229a", self.endpoint),
        ]:
            call(device, 3, (C.POINTER(GUID), C.c_uint, PTR, OUT),
                 (C.byref(GUID(iid)), 23, None, C.byref(target)))
        release(device)
        release(enum)
        self.sessions = []
        self.restore_muted = None
        self.closed = False

    def temporarily_unmute(self):
        self.restore_muted = self.read()['master_muted']
        call(self.endpoint, 14, (C.c_int, PTR), (0, None))

    def find_sessions(self):
        for _, meter, volume in self.sessions:
            release(meter)
            release(volume)
        self.sessions = []
        owned = {p.pid for p in psutil.Process().children(recursive=True) if p.name().lower() == "msedge.exe"}
        enum = PTR()
        call(self.manager, 5, (OUT,), (C.byref(enum),))
        count = C.c_int()
        call(enum, 3, (C.POINTER(C.c_int),), (C.byref(count),))
        for i in range(count.value):
            control = PTR()
            call(enum, 4, (C.c_int, OUT), (i, C.byref(control)))
            control2 = query(control, "bfb7ff88-7239-4fc9-8fa2-07c950be9c6d")
            pid = C.c_uint()
            call(control2, 14, (C.POINTER(C.c_uint),), (C.byref(pid),))
            if pid.value in owned:
                meter = query(control, "c02216f6-8c67-4b5b-9d00-d008e73e0064")
                volume = query(control, "87ce5498-68d6-44e5-9215-6da47ef883d8")
                self.sessions.append((pid.value, meter, volume))
            release(control2)
            release(control)
        release(enum)

    def read(self):
        # Resetting an HTML audio element can replace its WASAPI session.
        self.find_sessions()
        samples = []
        for pid, meter, volume in self.sessions:
            peak, level, muted = C.c_float(), C.c_float(), C.c_int()
            call(meter, 3, (C.POINTER(C.c_float),), (C.byref(peak),))
            call(volume, 4, (C.POINTER(C.c_float),), (C.byref(level),))
            call(volume, 6, (C.POINTER(C.c_int),), (C.byref(muted),))
            samples.append({"pid": pid, "peak": peak.value, "volume": level.value, "muted": bool(muted.value)})
        master, muted = C.c_float(), C.c_int()
        call(self.endpoint, 9, (C.POINTER(C.c_float),), (C.byref(master),))
        call(self.endpoint, 15, (C.POINTER(C.c_int),), (C.byref(muted),))
        return {"peak": max((s["peak"] for s in samples), default=0), "sessions": samples,
                "master_volume": master.value, "master_muted": bool(muted.value)}

    def close(self):
        if self.closed:
            return
        if self.restore_muted is not None:
            call(self.endpoint, 14, (C.c_int, PTR), (int(self.restore_muted), None))
        self.restored_muted = self.read()['master_muted']
        for _, meter, volume in self.sessions:
            release(meter)
            release(volume)
        release(self.endpoint)
        release(self.manager)
        ole.CoUninitialize()
        self.closed = True
