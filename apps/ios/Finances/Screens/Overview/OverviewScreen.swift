import FinancesKit
import SwiftUI

struct OverviewScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @Environment(Navigator.self) private var navigator
    @State private var view: OverviewView?
    @State private var failed = false
    @State private var history: HistoryState?
    @State private var picked: Pick?
    @State private var point: Int?
    @State private var launch: OverviewLaunch?
    @State private var opened: OpenedRow?

    private struct Key: Hashable {
        let revision: Int
        let params: OverviewParams?
    }

    private struct Pick: Equatable {
        let period: Period
        let date: String
    }

    private var day: String? {
        picked?.period == periods.period ? picked?.date : nil
    }

    private var params: OverviewParams? {
        periods.period.map { OverviewParams(period: $0, day: day) }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                Section {
                    PeriodBar(label: view?.period.label)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets())
                }
                if let view {
                    sections(view)
                } else if history == .failed {
                    HistoryFailedLines()
                } else if failed {
                    ErrorLine(text: "Overview unavailable")
                } else if store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "No data")
                }
            }
            .listSectionSpacing(16)
            .contentMargins(.top, 0, for: .scrollContent)
            .environment(\.defaultMinListRowHeight, 28)
            .fadesUnderTheBar()
            .sheet(item: $opened) { TransactionSheet(id: $0.id) }
            .refreshable { await store.load(demo: store.demo) }
            .task(id: Key(revision: store.revision, params: params)) { await load(proxy) }
            .onChange(of: periods.period) { _, period in
                point = nil
                if picked?.period != period { picked = nil }
            }
            .onChange(of: day) { _, new in
                if new != nil { withAnimation { proxy.scrollTo("days", anchor: .bottom) } }
            }
        }
    }

    @ViewBuilder private func sections(_ view: OverviewView) -> some View {
        Section {
            SpendingHero(view: view, point: $point) { set in
                Task { try? await store.setPreferences(set) }
            }
        }
        .id("chart")
        if let calendar = view.calendar {
            Section {
                MonthCalendar(grid: calendar.grid) { date in choose(date, in: view) }
            }
            .id("calendar")
        }
        if let breakdown = view.breakdown {
            BreakdownSection(breakdown: breakdown, period: view.period.param, month: view.linkMonth, openRow: open) {
                showTransactions(group: "category")
            }
        }
        if let calendar = view.calendar {
            if calendar.days.isEmpty, view.period.kind == .month {
                RecentSection(days: calendar.recent, open: open) { showTransactions(group: "day") }
            }
            ForEach(calendar.days, id: \.date) { list in
                DaySection(day: list, close: day == nil ? nil : { picked = nil }, open: open)
                    .id(list.date == calendar.days.first?.date ? "days" : list.date)
            }
        }
        YearSection(year: view.year) { month in
            Task { try? await periods.open(.month, on: "\(month)-01") }
        }
    }

    private func open(_ id: String) {
        opened = OpenedRow(id: id)
    }

    private func showTransactions(group: String) {
        guard let period = periods.period else { return }
        navigator.openTransactions(group: group, from: period.start, to: period.end)
    }

    private func choose(_ date: String, in view: OverviewView) {
        if view.period.kind == .month {
            picked = day == date ? nil : periods.period.map { Pick(period: $0, date: date) }
        } else {
            Task { try? await periods.open(view.period.kind, on: date) }
        }
    }

    private func load(_ proxy: ScrollViewProxy) async {
        await applyLaunch()
        guard !Task.isCancelled, let params else { return }
        let read: Read<OverviewView>? = await store.read("overview", params)
        guard !Task.isCancelled else { return }
        var loaded = read?.value
        history = read?.history
        if launch?.over == true, let headline = loaded?.headline { loaded?.headline = headline.stagedOver }
        view = loaded
        failed = read == nil && store.hasData
        if let longer = loaded?.longer { Task { await store.loadLonger(from: longer.from) } }
        guard loaded != nil, let asked = launch, asked.section != nil || asked.point != nil || asked.tapsCategories
        else { return }
        try? await Task.sleep(for: .milliseconds(600))
        if let section = asked.section { proxy.scrollTo(section, anchor: .top) }
        point = asked.point
        launch?.section = nil
        launch?.point = nil
        if asked.tapsCategories { showTransactions(group: "category") }
    }

    private func applyLaunch() async {
        guard launch == nil, periods.period != nil else { return }
        let options = OverviewLaunch(defaults: .standard)
        launch = options
        if let kind = options.kind { try? await periods.choose(kind) }
        if options.steps != 0 { try? await periods.step(options.steps) }
        picked = options.day.flatMap { date in periods.period.map { Pick(period: $0, date: date) } }
        if let preferences = options.preferences { try? await store.setPreferences(preferences) }
    }
}

private struct OpenedRow: Identifiable {
    let id: String
}

private extension View {
    @ViewBuilder func fadesUnderTheBar() -> some View {
        if #available(iOS 26.0, *) {
            scrollEdgeEffectStyle(.hard, for: .top)
        } else {
            self
        }
    }
}
