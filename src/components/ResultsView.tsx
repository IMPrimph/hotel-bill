import type { ValidateResponse } from "@/lib/types";
import CheckItem from "./CheckItem";

interface ResultsViewProps {
  result: ValidateResponse;
  onReset: () => void;
}

export default function ResultsView({ result, onReset }: ResultsViewProps) {
  const { bill, checks, summary } = result;

  const overallStatus =
    summary.failed > 0 ? "fail" : summary.warnings > 0 ? "warn" : "pass";

  return (
    <div className="results-container">
      <div className={`results-header results-${overallStatus}`}>
        <h1>
          {overallStatus === "pass"
            ? "Bill Looks Good"
            : overallStatus === "warn"
              ? "Some Concerns"
              : "Issues Found"}
        </h1>
        <div className="summary-stats">
          <span className="stat stat-pass">{summary.passed} passed</span>
          {summary.failed > 0 && (
            <span className="stat stat-fail">{summary.failed} failed</span>
          )}
          {summary.warnings > 0 && (
            <span className="stat stat-warn">{summary.warnings} warnings</span>
          )}
          {summary.skipped > 0 && (
            <span className="stat stat-skip">{summary.skipped} skipped</span>
          )}
        </div>
      </div>

      {bill.restaurant_name && (
        <div className="bill-info">
          <h2>{bill.restaurant_name}</h2>
          {bill.date && <p>{bill.date}</p>}
          {bill.bill_number && <p>Bill #{bill.bill_number}</p>}
        </div>
      )}

      <div className="bill-items">
        <h3>Items</h3>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, i) => (
              <tr key={i}>
                <td>{item.name}</td>
                <td>{item.qty}</td>
                <td>&#8377;{item.price}</td>
                <td>&#8377;{item.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="bill-totals">
          {bill.subtotal !== null && <p>Subtotal: <span>&#8377;{bill.subtotal}</span></p>}
          {bill.discount && (
            <p>
              Discount {bill.discount.label ? `(${bill.discount.label})` : ""}:
              <span>-&#8377;{bill.discount.amount}</span>
            </p>
          )}
          {bill.service_charge && (
            <p>
              Service Charge
              {bill.service_charge.percentage
                ? ` (${bill.service_charge.percentage}%)`
                : ""}
              : <span>&#8377;{bill.service_charge.amount}</span>
            </p>
          )}
          {bill.cgst && (
            <p>
              CGST ({bill.cgst.rate}%): <span>&#8377;{bill.cgst.amount}</span>
            </p>
          )}
          {bill.sgst && (
            <p>
              SGST ({bill.sgst.rate}%): <span>&#8377;{bill.sgst.amount}</span>
            </p>
          )}
          <p className="total">
            <strong>Total:</strong> <span><strong>&#8377;{bill.total}</strong></span>
          </p>
        </div>
      </div>

      <div className="checks-list">
        <h3>Validation Checks</h3>
        {checks.map((check) => (
          <CheckItem key={check.id} check={check} />
        ))}
      </div>

      {bill.raw_notes && (
        <div className="raw-notes">
          <h3>Additional Notes</h3>
          <p>{bill.raw_notes}</p>
        </div>
      )}

      <button onClick={onReset} className="btn btn-primary">
        Scan Another Bill
      </button>
    </div>
  );
}
