extension Edit {
    public static func review(_ transaction: Transaction, reviewed: Bool) -> Edit {
        Edit(
            title: reviewed ? "Marked reviewed" : "Marked unreviewed",
            forward: .setReviewed(transaction.id, reviewed),
            backward: .setReviewed(transaction.id, transaction.reviewed)
        )
    }
}

extension Change {
    static func setReviewed(_ id: String, _ reviewed: Bool) -> Change {
        Change(request: .patch("api/transactions/\(id)", ["reviewed": reviewed])) { snapshot in
            var next = snapshot
            next.transactions = snapshot.transactions.map { transaction in
                guard transaction.id == id else { return transaction }
                var changed = transaction
                changed.reviewed = reviewed
                return changed
            }
            return next
        }
    }
}
