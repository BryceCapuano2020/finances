import FinancesKit
import SwiftUI

struct OverviewScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @AppStorage("overview.compare") private var compare: String?
    @AppStorage("overview.chart") private var chart: String?
    @State private var view: OverviewView?
    @State private var failed = false
    @State private var picked: Pick?
    @State private var point: Int?
    @State private var launch: OverviewLaunch?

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
        periods.period.map { OverviewParams(period: $0, cmp: compare, chart: chart, day: day) }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                Section { PeriodBar(label: view?.period.label) }
                if let view {
                    sections(view)
                } else if failed {
                    ErrorLine(text: "Overview unavailable")
                } else if store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "No data yet")
                }
            }
            .listSectionSpacing(.compact)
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
            SpendingHero(view: view, point: $point, compare: $compare, chart: $chart)
        }
        .id("chart")
        if let calendar = view.calendar {
            Section {
                MonthCalendar(grid: calendar.grid) { date in choose(date, in: view) }
            }
            .id("calendar")
        }
        if let breakdown = view.breakdown {
            BreakdownSection(breakdown: breakdown, period: view.period.param)
        }
        if let calendar = view.calendar {
            if calendar.days.isEmpty, view.period.kind == .month {
                RecentSection(days: calendar.recent)
            }
            ForEach(calendar.days, id: \.date) { list in
                DaySection(day: list, close: day == nil ? nil : { picked = nil })
                    .id(list.date == calendar.days.first?.date ? "days" : list.date)
            }
        }
        YearSection(year: view.year) { month in
            Task { try? await periods.open(.month, on: "\(month)-01") }
        }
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
        var loaded: OverviewView? = await store.view("overview", params)
        guard !Task.isCancelled else { return }
        if launch?.over == true, let headline = loaded?.headline { loaded?.headline = headline.stagedOver }
        view = loaded
        failed = loaded == nil && store.hasData
        guard loaded != nil, let section = launch?.section else { return }
        try? await Task.sleep(for: .milliseconds(300))
        proxy.scrollTo(section, anchor: .top)
    }

    private func applyLaunch() async {
        guard launch == nil, periods.period != nil else { return }
        let options = OverviewLaunch(defaults: .standard)
        launch = options
        if let kind = options.kind { try? await periods.choose(kind) }
        if options.steps != 0 { try? await periods.step(options.steps) }
        picked = options.day.flatMap { date in periods.period.map { Pick(period: $0, date: date) } }
        point = options.point
    }
}
