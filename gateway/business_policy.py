"""Generate a review-only New API configuration from the deployed quota units.
Never modifies a running instance or accepts secrets.
"""
import argparse,json
from decimal import Decimal,ROUND_HALF_UP
from pathlib import Path
POLICY=json.loads(Path(__file__).with_name("business-policy.json").read_text())

def settings(quota_per_unit,usd_exchange_rate):
    q=Decimal(str(quota_per_unit)); r=Decimal(str(usd_exchange_rate))
    if not q.is_finite() or not r.is_finite() or q<=0 or r<=0 or q!=q.to_integral_value():
        raise ValueError("Use the deployed positive quota unit and actual CNY exchange rate")
    grant=int((Decimal(POLICY["signup_credit_cny"])*q/r).to_integral_value(rounding=ROUND_HALF_UP))
    if grant<1: raise ValueError("Quota unit too small")
    return {
      "GroupRatio":{POLICY["customer_group"]:float(POLICY["upstream_cost_multiplier"])},
      "QuotaForNewUser":grant,
      "PasswordRegisterEnabled":False,
      "RegisterEnabled":False,
      "WeChatAuthEnabled":False
    }

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--quota-per-unit",required=True)
    p.add_argument("--usd-exchange-rate",required=True)
    a=p.parse_args()
    print(json.dumps(settings(a.quota_per_unit,a.usd_exchange_rate),ensure_ascii=False,indent=2))
