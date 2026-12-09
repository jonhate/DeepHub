import unittest
from business_policy import settings
class PolicyTest(unittest.TestCase):
    def test_default_example(self):
        s=settings(500000,"7.3")
        self.assertEqual(s["QuotaForNewUser"],68493)
        self.assertEqual(s["GroupRatio"],{"default":1.3})
        self.assertFalse(s["PasswordRegisterEnabled"])
        self.assertFalse(s["RegisterEnabled"])
        self.assertFalse(s["WeChatAuthEnabled"])
    def test_unit_exchange(self):
        self.assertEqual(settings(500000,1)["QuotaForNewUser"],500000)
    def test_invalid(self):
        for q,r in [(0,7),(-1,7),(500000,0),(500000,"NaN"),("Infinity",7),(1.5,7)]:
            with self.assertRaises(ValueError): settings(q,r)
if __name__=="__main__": unittest.main()
