import unittest
from release import decision


class Publication(unittest.TestCase):
    def test_new_versions(self):
        for old, new in [('0.9.8','0.9.9'), ('0.9.9','0.9.10'), ('0.9.10','0.10.0'), ('0.10.0','1.0.0')]:
            self.assertTrue(decision(new, ['v'+old], old)[0])
            self.assertTrue(decision(new, ['v'+old])[0])

    def test_skip(self):
        self.assertFalse(decision('0.9.8', ['v0.9.8'], '0.9.7')[0])
        self.assertFalse(decision('0.9.8', ['v0.9.10'])[0])
        self.assertFalse(decision('0.9.8', [], '0.9.8')[0])
        self.assertFalse(decision('0.9.8', [], '0.9.9')[0])

    def test_invalid(self):
        for bad in ('0.9.08', '0.9.9-beta', '1.0', 'v1.2.3', '1.2.3\n'):
            with self.assertRaises(ValueError):
                decision(bad, [])


if __name__ == "__main__":
    unittest.main()
