import { parseAlert } from './alert-parser';

const at = new Date('2026-12-15T13:10:00+05:30');
const p = (text: string, from?: string) =>
  parseAlert({ text, from, receivedAt: at });

describe('parseAlert', () => {
  it('HDFC UPI debit', () => {
    const r = p(
      'Rs.349.00 has been debited from account **1234 to VPA swiggy@icici SWIGGY on 15-12-26. Your UPI transaction reference number is 633512345671.',
      'alerts@hdfcbank.net',
    );
    expect(r).toMatchObject({
      amount: 349,
      type: 'debit',
      merchant: 'Swiggy',
      account: 'HDFC ••1234',
      category: 'Food',
      noTime: false,
    });
    expect(r!.date).toEqual(at);
  });

  it('HDFC credit card at a merchant', () => {
    const r = p(
      'Thank you for using your HDFC Bank Credit Card ending 4455 for Rs 2499.00 at AMAZON PAY INDIA on 15-12-2026 13:09:51. Authorization code:- 123456',
    );
    expect(r).toMatchObject({
      amount: 2499,
      type: 'debit',
      merchant: 'Amazon Pay India',
      account: 'HDFC ••4455',
      category: 'Shopping',
    });
  });

  it('ICICI "debited … ; X credited"', () => {
    const r = p(
      'ICICI Bank Acct XX123 debited for Rs 286.00 on 15-Dec-26; UBER INDIA credited. UPI:633512345673. Call 18002662 for dispute.',
    );
    expect(r).toMatchObject({
      amount: 286,
      type: 'debit',
      merchant: 'Uber India',
      account: 'ICICI ••123',
      category: 'Transport',
    });
  });

  it('SBI "debited by 640.0 … trf to"', () => {
    const r = p(
      'Dear UPI user A/C X1234 debited by 640.0 on date 15Dec26 trf to RAVI KIRANA STORE Refno 633512345675. If not u? call 1800111109. -SBI',
    );
    expect(r).toMatchObject({
      amount: 640,
      type: 'debit',
      merchant: 'Ravi Kirana Store',
      account: 'SBI ••1234',
      category: 'Groceries',
    });
  });

  it('salary credit', () => {
    const r = p(
      'Rs.85,000.00 credited to a/c XX4321 on 15-12-26 by NEFT ACME SOFTWARE PVT LTD-SALARY DEC. Avl bal Rs 1,27,350.00 -HDFC Bank',
    );
    expect(r).toMatchObject({
      amount: 85000,
      type: 'credit',
      account: 'HDFC ••4321',
      category: 'Salary',
    });
    expect(r!.merchant).toContain('Acme Software');
  });

  it("Axis UPI/P2M with its own date + time, delivered late → uses the alert's time", () => {
    const r = p(
      'INR 1500.00 debited A/c no. XX1234 07-12-26 19:02:11 UPI/P2M/633512345674/HP PETROL PUMP Not you? SMS BLOCK 1234 to 919951860002 Axis Bank',
    );
    expect(r).toMatchObject({
      amount: 1500,
      type: 'debit',
      merchant: 'Hp Petrol Pump',
      category: 'Fuel',
      noTime: false,
    });
    expect(r!.date).toEqual(new Date('2026-12-07T19:02:00+05:30'));
  });

  it('Kotak "Sent Rs … to x@y"', () => {
    const r = p(
      'Sent Rs.512.00 from Kotak Bank AC X1234 to zomato@hdfc on 15-12-26.UPI Ref 633512345676. Not you, https://kotak.com/KBANKT/Fraud',
    );
    expect(r).toMatchObject({
      amount: 512,
      type: 'debit',
      merchant: 'Zomato',
      account: 'Kotak ••1234',
      category: 'Food',
    });
  });

  it('ICICI credit card "Info: MERCHANT" (and "at 01:23" is a time, not a shop)', () => {
    const r = p(
      'Your ICICI Bank Credit Card XX9876 has been used for a transaction of INR 2,499.00 on Dec 15, 2026 at 01:23:45. Info: AMAZON PAY INDIA. The Available Credit Limit is INR 1,20,000.00.',
    );
    expect(r).toMatchObject({
      amount: 2499,
      type: 'debit',
      merchant: 'Amazon Pay India',
      account: 'ICICI ••9876',
      category: 'Shopping',
    });
  });

  it('real HDFC email with a footer about OTP + offers is still read', () => {
    const r = p(
      'You have done a UPI txn. Check details! . Dear Customer, Rs.349.00 has been debited from account **1234 to VPA swiggy@icici SWIGGY on 15-12-26. Your UPI transaction reference number is 633512345671. If you did not authorize this transaction, please report it immediately by calling 18002586161. Warm Regards, HDFC Bank. Never share your OTP, PIN or password with anyone. Explore exciting offers on HDFC Bank Credit Cards — apply now!',
      'HDFC Bank InstaAlerts <alerts@hdfcbank.bank.in>',
    );
    expect(r).toMatchObject({
      amount: 349,
      type: 'debit',
      merchant: 'Swiggy',
      account: 'HDFC ••1234',
      category: 'Food',
    });
  });

  it('Kotak email "debited for Rs … towards UPI … to x@y" from the new .bank.in address', () => {
    const r = p(
      'Transaction alert for your Kotak Bank account . Dear Customer, We wish to inform you that your account xx4321 is debited for Rs. 512.00 on 15-Dec-2026 towards UPI transaction to zomato@hdfc. UPI Ref: 633512345676. Never share OTP/PIN with anyone. Kotak Mahindra Bank',
      'BankAlerts@kotak.bank.in',
    );
    expect(r).toMatchObject({
      amount: 512,
      type: 'debit',
      merchant: 'Zomato',
      account: 'Kotak ••4321',
      category: 'Food',
    });
  });

  it('UPI id only (no name) → the readable part becomes the name; QR codes / phone numbers stay unnamed', () => {
    expect(
      p(
        'Rs.150.00 has been debited from account **1760 to VPA ravi.kumar@okaxis on 15-12-26. Your UPI transaction reference number is 633512345690.',
      ),
    ).toMatchObject({
      merchant: 'Ravi Kumar',
    });
    expect(
      p(
        'Rs.80.00 has been debited from account **1760 to VPA paytmqr281005050101ab@paytm on 15-12-26.',
      )!.merchant,
    ).toBe('');
  });

  it('gives a tidy description with long numbers hidden', () => {
    const r = p(
      'Dear Customer, Rs.349.00 has been debited from account 50100123451760 to VPA swiggy@icici SWIGGY on 15-12-26. Your UPI transaction reference number is 633512345671.',
    );
    expect(r!.description).toMatch(
      /^Rs\.349\.00 has been debited from account ••1760 to VPA swiggy@icici SWIGGY/,
    );
    expect(r!.description).not.toContain('633512345671');
  });

  it('refund credit', () => {
    expect(
      p(
        'INR 499.00 credited to your A/c XX1234 on 15/12/2026 towards Refund from AMAZON PAY',
      ),
    ).toMatchObject({ amount: 499, type: 'credit', category: 'Refund' });
  });

  it('ignores OTPs, offers, reminders and declined', () => {
    expect(
      p(
        '123456 is your OTP for transaction of Rs 500.00 at AMAZON. Do not share.',
      ),
    ).toBeNull();
    expect(
      p('Get flat Rs 500 cashback up to Rs 1000 on your card. Apply now!'),
    ).toBeNull();
    expect(
      p('Your credit card bill of Rs 24,350.00 is due on 20-12-26.'),
    ).toBeNull();
    expect(
      p('Txn of Rs 999.00 at FLIPKART declined due to insufficient balance.'),
    ).toBeNull();
    expect(p('Hi, how are you?')).toBeNull();
  });

  it('own-account transfer → Transfer', () => {
    expect(
      p(
        'Rs 20,000.00 debited from A/c XX1234 on 15-12-26 by IMPS to SELF A/c XX4321. Ref 6612345678',
      ),
    ).toMatchObject({ category: 'Transfer' });
  });
});
