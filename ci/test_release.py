import unittest
from release import decision, render_notes


class Publication(unittest.TestCase):
    def test_new_versions(self):
        for old, new in [('0.9.8','0.9.9'), ('0.9.9','0.9.10'), ('0.9.10','0.10.0'), ('0.10.0','1.0.0')]:
            self.assertTrue(decision(new, ['v'+old], old)[0])
            self.assertTrue(decision(new, ['v'+old])[0])

    def test_notes(self):
        bounds = dict(strict_min_version="140.0", strict_max_version="162.*")
        changes = "## 0.9.10\nLatest entry\n## 0.9.9\nEarlier entry"
        body = render_notes("0.9.10", changes, bounds)
        self.assertIn("Latest entry", body)
        self.assertNotIn("Earlier entry", body)
        self.assertIn("MimeDeck-0.9.10.xpi", body)
        self.assertIn("140–162", body)
        for bad in ["", "## 0.9.10\n", changes + "\n## 0.9.10\nDuplicate"]:
            with self.assertRaises(ValueError):
                render_notes("0.9.10", bad, bounds)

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
