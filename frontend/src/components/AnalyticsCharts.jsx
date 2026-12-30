import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
  LineChart,
  Line,
} from 'recharts';

const BLUE_PALETTE = [
  '#2563EB',
  '#3B82F6',
  '#60A5FA',
  '#1D4ED8',
  '#93C5FD',
  '#BFDBFE',
  '#1E40AF',
  '#64748B',
];

const QUALITY_COLORS = {
  HIGH: '#16A34A',
  MEDIUM: '#F59E0B',
  LOW: '#DC2626',
};

const WEBSITE_STATUS_COLORS = {
  ACCESSIBLE: '#16A34A',
  NO_WEBSITE: '#F59E0B',
  NOT_ACCESSIBLE: '#DC2626',
  ERROR: '#DC2626',
  TIMEOUT: '#F59E0B',
  INVALID_URL: '#DC2626',
  ROBOTS_BLOCKED: '#64748B',
};

const numberFormatter = new Intl.NumberFormat();

function formatCount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? numberFormatter.format(num) : '0';
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.12)] text-xs">
      {label && <p className="font-semibold text-[#0F172A] mb-1.5">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#334155]">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || entry.payload?.fill || '#2563EB' }}
              />
              {entry.name}
            </span>
            <span className="font-bold text-[#0F172A] tabular-nums">
              {formatCount(entry.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, badge, className = '', children, isEmpty }) {
  return (
    <div
      className={`bg-white rounded-[16px] border border-[#E2E8F0] shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:shadow-[0_6px_18px_-4px_rgba(37,99,235,0.10)] transition-shadow duration-200 p-5 sm:p-6 ${className}`}
    >
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0F172A] tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
        </div>
        {badge && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#2563EB] border border-[#DBEAFE] shrink-0 tabular-nums">
            {badge}
          </span>
        )}
      </div>
      {isEmpty ? (
        <div className="h-64 flex items-center justify-center text-xs font-medium text-[#64748B] border border-dashed border-[#E2E8F0] rounded-xl bg-[#F8FAFC]">
          No database records available for this chart yet.
        </div>
      ) : (
        <div className="h-64 w-full">{children}</div>
      )}
    </div>
  );
}

function hasData(items) {
  return (
    Array.isArray(items) &&
    items.some((item) => (item.count ?? item.leads ?? item.businesses ?? 0) > 0)
  );
}

function sumCounts(items, key = 'count') {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, item) => sum + (Number(item?.[key]) || 0), 0);
}

export default function AnalyticsCharts({ leadsData, websitesData }) {
  const byPriority = leadsData?.leadsByPriority || [];
  const byCategory = leadsData?.leadsByCategory || [];
  const byLocation = leadsData?.leadsByLocation || [];
  const qualStats = leadsData?.qualificationStatistics || [];
  const crmBreakdown = leadsData?.crmStatusBreakdown || [];
  const monthlyTrends = leadsData?.monthlyLeadTrends || [];
  const websiteDist = websitesData?.websiteStatusDistribution || [];

  const totalLeadsTrend = sumCounts(monthlyTrends, 'leads');
  const totalBusinessesTrend = sumCounts(monthlyTrends, 'businesses');
  const totalCategoryLeads = sumCounts(byCategory, 'count');
  const totalPriorityLeads = sumCounts(byPriority, 'count');
  const totalPipelineLeads = sumCounts(crmBreakdown, 'count');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* 1. Lead Growth Trend (Full-width gradient area chart) */}
      <ChartCard
        title="Lead Growth Trend"
        subtitle="Monthly lead acquisition progression from your CRM database"
        badge={totalLeadsTrend > 0 ? `${formatCount(totalLeadsTrend)} total leads` : undefined}
        className="lg:col-span-2"
        isEmpty={!hasData(monthlyTrends)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={monthlyTrends} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="leadGrowthGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#DBEAFE" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={formatCount}
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="leads"
              name="CRM Leads"
              stroke="#2563EB"
              strokeWidth={2.5}
              fill="url(#leadGrowthGradient)"
              activeDot={{ r: 5, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 2. Lead Distribution (Modern Donut Chart by Category with real center total) */}
      <ChartCard
        title="Lead Distribution"
        subtitle="Category-wise CRM lead share"
        isEmpty={!hasData(byCategory)}
      >
        <div className="relative h-full w-full">
          {totalCategoryLeads > 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Total
              </span>
              <span className="text-xl font-bold text-[#0F172A] tabular-nums">
                {formatCount(totalCategoryLeads)}
              </span>
            </div>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={byCategory}
                dataKey="count"
                nameKey="name"
                cx="50%"
                cy="46%"
                innerRadius={54}
                outerRadius={82}
                paddingAngle={3}
                cornerRadius={4}
              >
                {byCategory.map((entry, idx) => (
                  <Cell key={entry.name} fill={BLUE_PALETTE[idx % BLUE_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#334155' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      {/* 5. Lead Quality Distribution (Donut Chart: High=Green, Medium=Amber, Low=Red) */}
      <ChartCard
        title="Lead Quality Distribution"
        subtitle="Priority tiers across qualified leads"
        isEmpty={!hasData(byPriority)}
      >
        <div className="relative h-full w-full">
          {totalPriorityLeads > 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Scored
              </span>
              <span className="text-xl font-bold text-[#0F172A] tabular-nums">
                {formatCount(totalPriorityLeads)}
              </span>
            </div>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={byPriority}
                dataKey="count"
                nameKey="name"
                cx="50%"
                cy="46%"
                innerRadius={54}
                outerRadius={82}
                paddingAngle={3}
                cornerRadius={4}
              >
                {byPriority.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={QUALITY_COLORS[entry.name] || BLUE_PALETTE[idx % BLUE_PALETTE.length]}
                  />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#334155' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      {/* 3. Lead Generation Comparison (Rounded Vertical Bar Chart with Blue Gradient) */}
      <ChartCard
        title="Lead Generation Comparison"
        subtitle="Top cities & areas generating CRM leads"
        isEmpty={!hasData(byLocation)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={byLocation} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="verticalBarBlue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#60A5FA" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: '#334155' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={formatCount}
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: '#EFF6FF' }} />
            <Bar
              dataKey="count"
              name="Leads"
              fill="url(#verticalBarBlue)"
              radius={[8, 8, 0, 0]}
              maxBarSize={44}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 4. Lead Pipeline Performance (Horizontal Bar Chart of CRM Stages) */}
      <ChartCard
        title="Lead Pipeline Performance"
        subtitle="Actual lead counts across CRM stages"
        badge={totalPipelineLeads > 0 ? `${formatCount(totalPipelineLeads)} in pipeline` : undefined}
        isEmpty={!hasData(crmBreakdown)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={crmBreakdown}
            layout="vertical"
            margin={{ top: 4, right: 18, left: 12, bottom: 0 }}
          >
            <defs>
              <linearGradient id="horizontalBarBlue" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#3B82F6" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
            <XAxis
              type="number"
              allowDecimals={false}
              tickFormatter={formatCount}
              tick={{ fontSize: 11, fill: '#334155' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={104}
              tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: '#EFF6FF' }} />
            <Bar
              dataKey="count"
              name="Leads"
              fill="url(#horizontalBarBlue)"
              radius={[0, 8, 8, 0]}
              barSize={20}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 6. Lead Activity Trend (Full-width Multi-Line Chart: Businesses Discovered vs Qualified Leads) */}
      <ChartCard
        title="Lead Activity Trend"
        subtitle="Monthly discovered businesses compared against qualified CRM leads"
        badge={
          totalBusinessesTrend > 0
            ? `${formatCount(totalBusinessesTrend)} discovered`
            : undefined
        }
        className="lg:col-span-2"
        isEmpty={!hasData(monthlyTrends)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={monthlyTrends} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={formatCount}
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: '12px', color: '#334155' }} />
            <Line
              type="monotone"
              dataKey="businesses"
              name="Businesses Discovered"
              stroke="#60A5FA"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#60A5FA', strokeWidth: 0 }}
              activeDot={{ r: 5.5, fill: '#3B82F6', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
            <Line
              type="monotone"
              dataKey="leads"
              name="Qualified CRM Leads"
              stroke="#2563EB"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 0 }}
              activeDot={{ r: 5.5, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Existing Qualification & Website Health Breakdowns */}
      <ChartCard
        title="Qualification Outcomes"
        subtitle="AI qualification decision breakdown"
        isEmpty={!hasData(qualStats)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={qualStats} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="qualBarBlue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#3B82F6" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: '#334155' }}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={formatCount}
              tick={{ fontSize: 12, fill: '#334155' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: '#EFF6FF' }} />
            <Bar
              dataKey="count"
              name="Leads"
              fill="url(#qualBarBlue)"
              radius={[8, 8, 0, 0]}
              maxBarSize={48}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Website Status Distribution"
        subtitle="Technical accessibility breakdown across analyzed websites"
        isEmpty={!hasData(websiteDist)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={websiteDist}
              dataKey="count"
              nameKey="name"
              cx="50%"
              cy="46%"
              innerRadius={48}
              outerRadius={80}
              paddingAngle={3}
              cornerRadius={4}
            >
              {websiteDist.map((entry, idx) => (
                <Cell
                  key={entry.name}
                  fill={
                    WEBSITE_STATUS_COLORS[entry.name] || BLUE_PALETTE[idx % BLUE_PALETTE.length]
                  }
                />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: '11px', color: '#334155' }} />
          </PieChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
