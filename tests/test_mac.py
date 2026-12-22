import os
import struct
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from sources import mac


def flt(v):
    return b"flt ", struct.pack("<f", v)


class FansTest(unittest.TestCase):
    def fans(self, values):
        with mock.patch.object(mac, "smc_read", lambda smc, key: values.get(key)):
            return mac.fans("open")

    def test_two_fans(self):
        self.assertEqual(self.fans({"FNum": (b"ui8 ", b"\x02"), "F0Ac": flt(2330.6), "F0Mx": flt(6800),
                                    "F1Ac": flt(2501), "F1Mx": flt(6800)}), [[2300, 6800], [2500, 6800]])

    def test_intel_fixed_point(self):
        self.assertEqual(self.fans({"FNum": (b"ui8 ", b"\x01"), "F0Ac": (b"fpe2", struct.pack(">H", 1800 * 4)),
                                    "F0Mx": (b"fpe2", struct.pack(">H", 5900 * 4))}), [[1800, 5900]])

    def test_stopped(self):
        self.assertEqual(self.fans({"FNum": (b"ui8 ", b"\x01"), "F0Ac": flt(0), "F0Mx": flt(6800)}), [[0, 6800]])

    def test_no_fans_or_no_controller(self):
        self.assertEqual(self.fans({"FNum": (b"ui8 ", b"\x00")}), [])
        self.assertEqual(self.fans({}), [])
        self.assertEqual(mac.fans(None), [])


if __name__ == "__main__":
    unittest.main()
