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


class HeatTest(unittest.TestCase):
    def test_from_the_temperature(self):
        self.assertEqual([mac.heat_level(d, 0) for d in (45, 59.9, 60, 79.9, 80, 94.9, 95, 110)], [0, 0, 1, 1, 2, 2, 3, 3])

    def test_macos_can_only_raise_it(self):
        self.assertEqual(mac.heat_level(50, 2), 2)
        self.assertEqual(mac.heat_level(88, 0), 2)
        self.assertEqual(mac.heat_level(50, 4), 3)

    def test_without_sensors_it_is_macos_level(self):
        self.assertEqual([mac.heat_level(None, n, 3) for n in (0, 1, 3)], [0, 1, 3])

    def test_it_does_not_flicker(self):
        self.assertEqual([mac.heat_level(d, 0, 2) for d in (81, 78, 76.9, 57, 56.9)], [2, 2, 1, 1, 0])

    def test_the_hotter_part_counts(self):
        values = {"Tp01": flt(60), "Tp02": flt(70), "Tg01": flt(90), "Tg02": flt(80), "Te01": flt(0)}
        with mock.patch.object(mac, "smc_read", lambda smc, key: values.get(key)):
            self.assertEqual(mac.chip_temperature("open", list(values)), 85)
            self.assertIsNone(mac.chip_temperature("open", ["Te01", "Tp99"]))
            self.assertIsNone(mac.chip_temperature(None, []))

    def test_only_the_chips_sensors(self):
        names = ["FNum", "TB0T", "Tp01", "Te05", "Tg0f", "Ts0P"]
        def call(smc, ask):
            return names[struct.unpack_from("<I", ask, 44)[0]].encode()[::-1] + bytes(76)
        with mock.patch.object(mac, "smc_read", lambda smc, key: (b"ui32", struct.pack(">I", len(names)))), \
                mock.patch.object(mac, "smc_call", call):
            self.assertEqual(mac.chip_sensors("open"), ["Tp01", "Te05", "Tg0f"])
        self.assertEqual(mac.chip_sensors(None), [])


if __name__ == "__main__":
    unittest.main()
