export type DebtDirection = "borrowed" | "lent";

export interface DebtPerson {
  name: string;
  phone?: string;
}

export interface DebtPayment {
  _id: string;
  amount: number;
  date: string;
  note: string;
}

/** 🤝 money between me and someone — borrowed (I owe) or lent (they owe me) */
export interface Debt {
  _id: string;
  direction: DebtDirection;
  person: DebtPerson;
  amount: number;
  date: string;
  dueAt?: string;
  note: string;
  payments: DebtPayment[];
  settledAt?: string;
  splitId?: string;
  paid: number;
  remaining: number;
}

export interface DebtInput {
  direction: DebtDirection;
  person: DebtPerson;
  amount: number;
  date?: string;
  dueAt?: string | null;
  note?: string;
}

export interface DebtSummary {
  iOwe: number;
  owedToMe: number;
  overdue: number;
  /** net: + = they owe me · − = I owe them */
  people: { name: string; phone?: string; iOwe: number; owesMe: number; net: number; count: number }[];
}
