import FinancesKit
import Foundation

struct ScheduleLaunch {
    let adds: Bool
    let late: Bool
    var done = false

    init?(defaults: UserDefaults) {
        #if DEBUG
        let show = defaults.string(forKey: "budgetShow")
        adds = show == "add"
        late = show == "late"
        #else
        return nil
        #endif
    }

    @MainActor
    static func addLate(to store: AppStore) async {
        let form: ScheduleForm? = await store.view("scheduleDraft", ScheduleFormParams(id: nil))
        guard var draft = form?.draft else { return }
        draft.name = "Northwest Community Water and Sewer Co"
        draft.amount = "45"
        draft.next = String(draft.next.prefix(8)) + "02"
        try? await store.saveEntry(nil, draft)
    }
}
