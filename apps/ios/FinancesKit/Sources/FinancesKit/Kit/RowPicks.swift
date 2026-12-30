extension TransactionPicksView {
    public func kept(_ selection: Set<String>) -> Set<String> {
        selection.intersection(ids)
    }

    public func chosen(_ selection: Set<String>) -> [String] {
        ids.filter(selection.contains)
    }

    public func offersAll(olderDone: Bool) -> Bool {
        all && olderDone
    }

    public func allSplit(_ chosen: [String]) -> Bool {
        !chosen.isEmpty && Set(chosen).isSubset(of: splits)
    }
}
