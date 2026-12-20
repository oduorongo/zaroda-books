import Link from "next/link";

export const metadata = {
  title: "User guide — Zaroda Books",
  description:
    "How to keep a school's books of accounts in Zaroda Books: setting up, receipts and capitation, payments and "
    + "vouchers, cash and bank, closing months, reports, bank reconciliation and audit.",
  alternates: { canonical: "/guide" },
};

const UPDATED = "20 December 2026";

const SECTIONS: [string, string][] = [
  ["start", "1. Getting started"],
  ["people", "2. People and what they may do"],
  ["books", "3. Schools, accounts and financial years"],
  ["vote-heads", "4. Vote heads"],
  ["receipts", "5. Receipts and capitation"],
  ["payments", "6. Payments and vouchers"],
  ["authorisation", "7. The head’s authorisation"],
  ["cash-bank", "8. Cash and bank"],
  ["projects", "9. Projects (infrastructure)"],
  ["reports", "10. The final books"],
  ["reconciliation", "11. Bank reconciliation and closing a month"],
  ["year-end", "12. Year end and the next year"],
  ["audit", "13. Audit"],
  ["problems", "14. Common problems and how to fix them"],
  ["help", "15. Getting help"],
];

export default function GuidePage() {
  return (
    <>
      <h1>User guide</h1>
      <p className="sub">Last updated {UPDATED}</p>

      <p>
        Zaroda Books keeps the books of accounts of Kenyan primary, junior and senior schools. You enter what
        came in and what went out; the cash book, ledger, trial balance, cash flow, bank reconciliation and the
        Ministry’s acknowledgement are prepared from those entries. This guide follows the order a bursar works
        in, from setting up to sending the year for audit.
      </p>
      <p>
        Everything works on a phone. To keep a copy of this guide, use your browser’s <strong>Print</strong> and
        choose <strong>Save as PDF</strong>.
      </p>

      <h2>Contents</h2>
      <ul>
        {SECTIONS.map(([id, title]) => (
          <li key={id}><a href={`#${id}`}>{title}</a></li>
        ))}
      </ul>

      <h2 id="start">1. Getting started</h2>
      <h3>Sign up</h3>
      <ol>
        <li>Open <Link href="/signup">zarodabooks.com/signup</Link>.</li>
        <li>Enter your full name, your practice or school group, your role (head of institution, bursar,
          auditor or freelance accountant) and your email address.</li>
        <li>Open the email Zaroda sends and set your password.</li>
      </ol>
      <p>
        Your first book is free: one account, for one school, at one level, for one financial year. It opens
        once Zaroda approves your account. To hurry it, call or WhatsApp the number at the end of this guide.
      </p>

      <h3>Find your way around</h3>
      <p>The menu on the left (at the top on a phone) holds everything for the book that is open:</p>
      <table className="prose-table">
        <tbody>
          <tr><td><strong>School</strong></td><td>Switch between the schools, accounts and years you keep.</td></tr>
          <tr><td><strong>Receipts</strong></td><td>Money received, including capitation.</td></tr>
          <tr><td><strong>Capitation letter</strong></td><td>The letter acknowledging capitation to the Ministry.</td></tr>
          <tr><td><strong>Cash and bank</strong></td><td>Drawing cash from the bank, and banking cash.</td></tr>
          <tr><td><strong>Payments</strong></td><td>Money paid out, with its voucher.</td></tr>
          <tr><td><strong>FINAL BOOKS</strong></td><td>Cash book, ledger, trial balance, cash flow and bank reconciliation.</td></tr>
          <tr><td><strong>Book progress</strong></td><td>Where the book stands: written up, closed, sent for audit, audited.</td></tr>
          <tr><td><strong>Audit queries</strong></td><td>Questions from the auditor, with a count of those waiting.</td></tr>
          <tr><td><strong>Vote heads</strong></td><td>The book’s vote heads and what each has received and spent.</td></tr>
          <tr><td><strong>Book settings</strong></td><td>School name, year, account type, the head’s authorisation, sending for audit.</td></tr>
          <tr><td><strong>People</strong></td><td>Who can reach your books (owner only).</td></tr>
          <tr><td><strong>Subscription</strong></td><td>What you hold and paying for more.</td></tr>
        </tbody>
      </table>
      <p>
        At <a href="/app/devices">zarodabooks.com/app/devices</a> you can see where you are signed in and sign
        out a lost phone.
      </p>

      <h2 id="people">2. People and what they may do</h2>
      <p>
        Everyone on your books can read them. Their <strong>role</strong> decides what they may change, and the
        server checks it, so hiding a button is never the only protection.
      </p>
      <table className="prose-table">
        <tbody>
          <tr><td><strong>Owner</strong></td><td>Everything, including opening books, reopening closed months, the subscription and inviting people.</td></tr>
          <tr><td><strong>Accountant</strong></td><td>Posts, amends and deletes entries, closes months, manages vote heads and opening balances, sends books for audit.</td></tr>
          <tr><td><strong>Bursar</strong></td><td>Posts and amends entries. Cannot delete one, or close a month.</td></tr>
          <tr><td><strong>Viewer</strong></td><td>Reads and prints. Changes nothing.</td></tr>
          <tr><td><strong>Authoriser</strong></td><td>The head of institution: reads, and authorises payments. Posts nothing.</td></tr>
        </tbody>
      </table>
      <h3>Invite someone</h3>
      <ol>
        <li>Open <strong>People</strong> and go to <strong>Invite someone</strong>.</li>
        <li>Enter their email, choose their role and choose <strong>Which books</strong>: every school, or one
          school only (for a bursar who works at one school).</li>
        <li>They are emailed a link that works once and lapses after 14 days. The link is also shown on the
          page; if the email does not arrive, send it to them yourself, for example on WhatsApp. Anyone holding
          it can join, so never post it anywhere public.</li>
      </ol>

      <h2 id="books">3. Schools, accounts and financial years</h2>
      <p>
        A <strong>book</strong> is one account of one school for one financial year, for example LUORO JUNIOR
        SCHOOL — Tuition — 2025/26. The financial year runs from <strong>1 July to 30 June</strong>, and each
        book has twelve monthly periods.
      </p>
      <p>The accounts a school can keep are Tuition, Operations, Infrastructure, Boarding and Lunch.</p>
      <h3>Create a book</h3>
      <ol>
        <li>Choose <strong>Create the book</strong> in the menu.</li>
        <li>Enter the <strong>Name of school</strong>. Spell it exactly the same for every book of that school:
          books under the same name share one school and one subscription for that level and year.</li>
        <li>Choose the <strong>School level</strong>, the <strong>Financial year</strong> and the
          <strong> Account</strong>. The vote heads that will be opened are listed, from the Ministry’s chart for
          that level and account.</li>
        <li>Create it. A second book for the same school and level (Operations alongside Tuition, say) needs the
          subscription for that level and year, paid by M-Pesa on the same page.</li>
      </ol>
      <p>
        The level, account and year fix the chart of accounts and the twelve months. While a book is still
        empty, its year and account type can be corrected in <strong>Book settings</strong>; once entries are
        posted they are fixed.
      </p>
      <h3>Opening balances</h3>
      <p>
        At the top of <strong>Receipts</strong>, enter the <strong>Cash in hand</strong> and <strong>Balance at
        bank</strong> from last year’s closing balance sheet. If last year is kept in Zaroda Books too, the new
        year’s opening follows last year’s closing on its own until last year’s June is closed.
      </p>
      <h3>Subscription</h3>
      <p>
        One payment per school level, per financial year, covers every account that level keeps — tuition,
        operations, infrastructure, boarding and lunch. Open <strong>Subscription</strong> to see what you hold,
        pay by M-Pesa and download the receipt.
      </p>

      <h2 id="vote-heads">4. Vote heads</h2>
      <p>
        <strong>Vote heads</strong> lists the book’s vote heads, what each has received and spent, and its
        balance. For a capitation account it also shows the rates per learner and what they come to at the
        enrolment used. A receipt allocated to a vote head credits it and a payment debits it, so an unspent vote
        carries a credit balance. Owners and accountants can add or change vote heads.
      </p>

      <h2 id="receipts">5. Receipts and capitation</h2>
      <p>
        Money reaches the school in cash and is then banked. A receipt is entered once, and the vote heads are
        analysed on the receipt; the banking that follows touches no vote head.
      </p>
      <h3>A capitation receipt</h3>
      <ol>
        <li>Open <strong>Receipts</strong>.</li>
        <li>In <strong>Financial year</strong>, choose the year the circular belongs to, or <strong>All
          years</strong>. The list opens on the book’s own year.</li>
        <li>Choose the <strong>circular this money came under</strong>. Its rates per learner and flat amounts
          are filled in below. Check them against your copy of the circular; change any the Ministry changed.</li>
        <li>Enter the <strong>Date received</strong>, the <strong>Particulars</strong> and the amount received.
          The receipt number is given automatically unless you type one.</li>
        <li>The system works out the enrolment from the amount and the rates, and splits the receipt over the
          vote heads so the split equals the amount to the cent. Any rounding falls to the basic or residual
          vote head.</li>
        <li>Leave <strong>Banked</strong> ticked if the money went to the bank, and fill in <strong>Date banked,
          if later</strong> when it was banked on another day. Untick it only if the money stayed in the cash
          box; bank it later from <strong>Cash and bank</strong>.</li>
        <li>Save. Open <strong>Acknowledgement</strong> beside the receipt to print the acknowledgement for the
          Ministry: the enrolment used and the split per vote head.</li>
      </ol>
      <p>The circular list also offers:</p>
      <ul>
        <li><strong>Circular not yet out — split like an earlier circular</strong> (primary): an estimate in an
          earlier circular’s proportions. Amend the receipt when the circular comes.</li>
        <li><strong>No circular — I’ll enter the figures</strong>: type each rate and flat amount yourself.
          Use this for a circular that is not in the list.</li>
      </ul>
      <p>
        The enrolment worked out is kept on the receipt as fact. If the Ministry’s rates change later, the
        receipt does not change.
      </p>
      <h3>Other receipts</h3>
      <p>
        Accounts funded per vote head rather than per learner (infrastructure, boarding, lunch) ask for the
        amount received and how much of it goes to each vote head. The vote heads must add up to the amount
        received before the receipt can be saved.
      </p>
      <h3>The capitation letter</h3>
      <p>
        <strong>Capitation letter</strong> prepares the letter acknowledging the funds. Fill in the addresses,
        signatory and bank accounts once; they are reused every term.
      </p>
      <h3>Amending or deleting a receipt</h3>
      <p>
        Use <strong>Amend</strong> beside the receipt. Deleting is open to owners and accountants only, and a
        receipt’s banking is deleted with it.
      </p>

      <h2 id="payments">6. Payments and vouchers</h2>
      <h3>Enter a payment</h3>
      <ol>
        <li>Open <strong>Payments</strong>.</li>
        <li>Enter the <strong>Date</strong> and choose <strong>Paid by</strong>: Bank or Cash. A bank payment
          takes the <strong>Cheque no.</strong></li>
        <li>Enter the <strong>Payee / paid to</strong> and a <strong>Narration</strong>, for example
          “Text Book Centre — exercise books”.</li>
        <li>Under <strong>Charged to</strong>, enter an amount against each vote head the payment is charged
          to. Beside each one you see what is on the vote at that date and what is left if you post.</li>
        <li>Attach the <strong>Supporting documents</strong> (invoice, receipt, LPO), or note that they are on
          the paper file.</li>
        <li>Save. The voucher number is assigned on save.</li>
      </ol>
      <p>
        Cash in hand can never go below zero: if there is not enough cash on that date, draw cash from the bank
        first (see <a href="#cash-bank">Cash and bank</a>).
      </p>
      <h3>Voucher numbers</h3>
      <p>
        Vouchers are numbered 1, 2, 3 … through the financial year in date order. Entering a payment with an
        earlier date renumbers the ones after it, so the numbers always run in date order with no gaps.
      </p>
      <h3>Print vouchers</h3>
      <ul>
        <li>One voucher: choose <strong>View voucher</strong>, then <strong>Download PDF</strong> or
          <strong> Print</strong>. The voucher number prints large in the box at the top right.</li>
        <li>Many vouchers: on <strong>Payments</strong>, choose <strong>Download vouchers</strong> for a range
          of dates, or tick the ones you want. <strong>Print the year’s voucher book</strong> prints every
          voucher of the year, one to a page.</li>
      </ul>

      <h2 id="authorisation">7. The head’s authorisation</h2>
      <p>
        Whoever keeps the books never authorises for the head. In <strong>Book settings</strong>, the owner
        chooses how the head of institution authorises payments, and enters the head’s name, TSC number and
        email:
      </p>
      <ul>
        <li><strong>By email link and code</strong>: the head receives a link and a code by email, ticks the
          payments to authorise and gives a reason for any held back.</li>
        <li><strong>By signed paper schedule</strong>: print the list, have the head sign it, then
          <strong> Record the signed schedule</strong> with the date signed.</li>
        <li><strong>The head signs in as authoriser</strong>: invite the head from People as Authoriser.</li>
      </ul>
      <p>
        <strong>Payments → Authorisation</strong> shows each payment’s state. A payment amended after it was
        authorised shows as not authorised until the head authorises it again. The same page lists payments
        with no supporting documents.
      </p>

      <h2 id="cash-bank">8. Cash and bank</h2>
      <p>
        <strong>Cash and bank</strong> records money moving between the cash box and the bank. It touches no
        vote head and is not income or expenditure.
      </p>
      <ol>
        <li>Enter the <strong>Date</strong>.</li>
        <li>Choose the <strong>Direction</strong>: <strong>Draw cash from the bank</strong> (a withdrawal) or
          <strong> Bank the cash</strong>.</li>
        <li>Enter the cheque number for a withdrawal, the particulars and the amount, and save.</li>
      </ol>
      <p>
        Cash in hand cannot go below zero on any day, and a month cannot be closed while it is. The bank
        balance may go below zero when the statement shows the account overdrawn, for example by bank charges.
      </p>

      <h2 id="projects">9. Projects (infrastructure)</h2>
      <p>
        On the Infrastructure account, name the project on the receipt and choose its SCDE approval and status.
        <strong> Projects and SCDE approvals</strong> lists the projects; attach each project’s SCDE approval
        before paying for it, and choose the project on each payment for it.
      </p>

      <h2 id="reports">10. The final books</h2>
      <p>
        Open <strong>FINAL BOOKS</strong>. Every report is worked out from the entries each time you open it, so
        it is always up to date. Choose the month at the top. Each report has <strong>Download PDF</strong>,
        <strong> Download CSV</strong> (for Excel) and <strong>Print</strong>; <strong>PDF of all months with
        entries</strong> prints the whole year at once.
      </p>
      <table className="prose-table">
        <tbody>
          <tr><td><strong>Cash book</strong></td><td>The analysed cash book: receipts and payments in cash and bank columns, analysed by vote head, with balances brought and carried down.</td></tr>
          <tr><td><strong>Ledger</strong></td><td>Each vote head’s account: receipts credited, payments debited, and its balance. Each account has its ledger folio (L.F.), the vote head’s number in the chart; the cash book prints it under each vote head’s column and the trial balance beside each vote head.</td></tr>
          <tr><td><strong>Trial balance</strong></td><td>Proves the book balances. A month cannot close until it does.</td></tr>
          <tr><td><strong>Cash flow</strong></td><td>Money in and out over the period, ending in the closing cash and bank.</td></tr>
          <tr><td><strong>Bank reconciliation</strong></td><td>The book’s bank balance against the bank statement (next section).</td></tr>
        </tbody>
      </table>
      <p><strong>Book progress</strong> shows the year step by step: payments, authorisation, closing, audit.</p>

      <h3>Printing the whole set at once</h3>
      <p>
        Open <strong>Print the books</strong>. Tick the months and the parts, then press <strong>Download the
        books</strong>. You get one PDF: a contents page with page numbers and signature lines, then the cash
        book, ledger, trial balance, cash flow, bank reconciliation (as at the last month ticked), payment vouchers and capitation
        acknowledgements, in that order. Print it once.
      </p>
      <ul>
        <li>The vouchers run from the first number to the last, so the printer stacks them with voucher 1 at the bottom and the last on top.</li>
        <li>Each month is marked <strong>Printed</strong>, <strong>Not printed</strong> or <strong>Changed since printed</strong>. A month is changed if an entry in it, or in an earlier month, was amended after you printed it. Reprint those.</li>
        <li><strong>New since last print</strong> ticks only the months not printed yet or changed since, so nothing is printed twice. The page warns you if you tick a month that is already printed.</li>
        <li>The list at the foot of the page shows every earlier print: when, by whom, which months and which parts.</li>
      </ul>

      <h2 id="reconciliation">11. Bank reconciliation and closing a month</h2>
      <h3>Reconcile</h3>
      <ol>
        <li>Open <strong>FINAL BOOKS → Bank reconciliation</strong> and choose the month.</li>
        <li>Enter the <strong>closing balance from the bank statement</strong> and the statement date. Copy it
          from the statement; it is never worked out from the book.</li>
        <li>Tick each entry that appears on the statement. Entries left unticked are listed as deposits not yet
          credited or cheques not yet presented.</li>
        <li>Read the <strong>Difference</strong>. When it is 0.00, the book agrees with the statement.</li>
        <li>Attach the month’s bank statement under <strong>Bank statements</strong>.</li>
      </ol>
      <p>
        If there is a difference, read the entries off the statement and post them: charges and standing orders
        as payments, interest and direct credits as receipts. See <a href="#problems">Common problems</a> for
        how to find a difference quickly.
      </p>
      <h3>Close the month</h3>
      <p>
        Once the book agrees with the statement and the trial balance balances, <strong>Close</strong> the
        month (owner or accountant). Closing carries the balances forward and freezes the month: nothing dated
        in it can be posted, amended or deleted. Closing a month also closes any open months before it.
      </p>
      <h3>Reopen a month</h3>
      <p>
        Only the owner reopens, with a reason, which is written to the audit log. Reopening reopens every
        closed month of the year and takes the book back from the auditor.
      </p>

      <h2 id="year-end">12. Year end and the next year</h2>
      <ol>
        <li>Close June on the bank reconciliation.</li>
        <li>Choose <strong>Start 2026/27</strong> (or the next year). The new book opens with this year’s closing
          cash and bank as its opening balances.</li>
        <li>You can start next year before June is closed and keep working on both: the new year’s opening
          follows this year’s closing until June is closed.</li>
      </ol>

      <h2 id="audit">13. Audit</h2>
      <h3>Send the books for audit</h3>
      <ol>
        <li>Set the school’s county and sub-county in <strong>Book settings</strong>: an auditor covers a
          place.</li>
        <li>Close the year’s last month and attach the bank statements.</li>
        <li>In <strong>Book settings</strong>, choose the auditor and send (owner or accountant).</li>
      </ol>
      <p>
        When the head of institution hands over during the year, record it under <strong>Head of institution
        handing over</strong> to send their months for a handover audit.
      </p>
      <h3>Audit queries</h3>
      <p>
        The auditor’s questions appear under <strong>Audit queries</strong>, marked ⚑ on the entry they concern.
        A query is addressed to whoever keeps the books or to the head of institution, who answers it from
        email. Answer each query, attaching information where needed; the auditor closes it when settled.
        Open queries do not stop you closing a month.
      </p>
      <p>The auditor’s reports on the school appear in <strong>Book settings</strong>, read-only.</p>

      <h2 id="problems">14. Common problems and how to fix them</h2>

      <h3>The circular I need is not in the list</h3>
      <ul>
        <li>Set <strong>Financial year</strong> to <strong>All years</strong>. A circular belongs to the year of
          its date: one dated October 2025 is under 2025/26, even if the money is for an earlier term.</li>
        <li>Check you are in the right school: a primary school sees primary circulars only.</li>
        <li>If it is still missing, choose <strong>No circular — I’ll enter the figures</strong> and send the
          circular to Zaroda so it can be added.</li>
      </ul>

      <h3>“Cash in hand is negative”</h3>
      <p>
        The cash box would hold less than nothing on that date. Enter the withdrawal from the bank that paid
        for it, dated on or before the payment, in <strong>Cash and bank</strong>. If the money was in fact paid
        by cheque, change the payment to <strong>Paid by: Bank</strong>.
      </p>

      <h3>The bank reconciliation will not balance</h3>
      <ol>
        <li>Check the statement balance you typed against the paper statement.</li>
        <li>Tick off every entry that is on the statement.</li>
        <li><strong>Is the difference exactly twice one entry?</strong> Then that entry was posted on the wrong
          side, for example money that came in was posted as a payment. Delete it and post it the right way.</li>
        <li><strong>Is the statement higher than the book?</strong> Money came in that the book does not show:
          interest, a refund, a deposit. Post it as a receipt. Bank charges never explain this.</li>
        <li><strong>Is the statement lower than the book?</strong> Money went out that the book does not show:
          charges, a standing order, a cheque not entered. Post it as a payment.</li>
        <li>Still different? Compare the book’s bank balance with the statement month by month to find the
          first month they part, then compare that month line by line.</li>
      </ol>

      <h3>“This month is closed”</h3>
      <p>
        Entries cannot be posted, amended or deleted in a closed month. Ask the owner to reopen it on the bank
        reconciliation, with the reason. Close it again when the correction is made.
      </p>

      <h3>A voucher number is wrong</h3>
      <p>
        Voucher numbers follow the payment dates. A wrong number usually means a payment carries the wrong date:
        amend the date and the numbers follow.
      </p>

      <h3>The school name, year or account type cannot be changed</h3>
      <p>
        These are fixed once entries are posted. While a book is empty, correct them in <strong>Book
        settings</strong>. Otherwise delete the entries first, or ask Zaroda for help.
      </p>

      <h3>The head did not receive the authorisation email</h3>
      <p>
        Check the head’s email in <strong>Book settings</strong>, then ask them to look in their spam folder.
        A link lasts 7 days and a code 15 minutes; send a new one if it has lapsed.
      </p>

      <h2 id="help">15. Getting help</h2>
      <p>
        Call or WhatsApp <a href="tel:+254724282065">0724 282 065</a>, or email{" "}
        <a href="mailto:support@zarodabooks.com">support@zarodabooks.com</a>. Say which school, account and
        financial year you are working in, and send a screenshot of the page.
      </p>
    </>
  );
}
