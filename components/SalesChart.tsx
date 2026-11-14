'use client';

import React, { useState, useEffect } from 'react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend
} from 'recharts';

interface ChartData {
  date: string;
  profit: number;
  revenue: number;
}

export default function SalesChart({ data = [] }: { data: ChartData[] }) {
  const [isMounted, setIsMounted] = useState(false);

  // 🛡️ تفادي تحذير الـ Width(-1) و Height(-1) في Next.js
  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return (
      <div className="h-72 w-full flex items-center justify-center bg-gray-50/50 rounded-xl">
        <span className="text-xs text-gray-400 font-mono">Loading chart engine...</span>
      </div>
    );
  }

  // حالة عدم وجود بيانات للأيام السبعة الماضية
  if (!data || data.length === 0) {
    return (
      <div className="h-72 w-full flex flex-col items-center justify-center bg-gray-50/60 rounded-xl border border-dashed border-gray-200">
        <span className="text-3xl mb-1">📈</span>
        <p className="text-sm font-semibold text-gray-600">No sales recorded in the last 7 days.</p>
        <p className="text-xs text-gray-400">Launch Night Harvest to fetch new settled orders.</p>
      </div>
    );
  }

  // دالة اختصار الأرقام الكبيرة على المحور العمودي
  const formatYAxis = (val: number) => {
    if (val >= 1000) return `$${(val / 1000).toFixed(1)}k`;
    return `$${val}`;
  };

  return (
    <div className="h-72 w-full mt-2" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
          <defs>
            {/* تدريج لوني للأرباح الصافية (أخضر زمردي) */}
            <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.35}/>
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.0}/>
            </linearGradient>

            {/* تدريج لوني للمبيعات الإجمالية (نيلي/Indigo) */}
            <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366F1" stopOpacity={0.25}/>
              <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0}/>
            </linearGradient>
          </defs>

          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
          
          <XAxis 
            dataKey="date" 
            tick={{ fill: '#9CA3AF', fontSize: 11, fontWeight: 500 }} 
            axisLine={false} 
            tickLine={false} 
            dy={8} 
          />
          
          <YAxis 
            tick={{ fill: '#9CA3AF', fontSize: 11, fontWeight: 500 }} 
            axisLine={false} 
            tickLine={false} 
            tickFormatter={formatYAxis} 
            dx={-5} 
          />

          {/* وسيلة إيضاح علوية تبين كل خط واش يعني */}
          <Legend 
            verticalAlign="top" 
            align="right"
            iconType="circle"
            wrapperStyle={{ paddingBottom: '12px', fontSize: '11px', fontWeight: 600 }}
            formatter={(value) => (
              <span className="text-gray-700 ml-1">
                {value === 'revenue' ? 'Gross Revenue' : 'Net Profit (Safe)'}
              </span>
            )}
          />

          {/* نافذة التفاصيل عند تمرير الفأرة */}
          <Tooltip 
            contentStyle={{ 
              borderRadius: '12px', 
              backgroundColor: '#111827', 
              border: '1px solid #374151',
              boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.3)',
              color: '#FFFFFF',
              fontSize: '12px',
              padding: '8px 12px'
            }}
            labelStyle={{ fontWeight: 'bold', color: '#9CA3AF', marginBottom: '4px' }}
            formatter={(value: any, name: any) => {
              const label = name === 'profit' ? '👑 Net Profit' : '💵 Gross Revenue';
              const num = typeof value === 'number' ? value : parseFloat(value || 0);
              return [`$${num.toFixed(2)}`, label];
            }}
          />

          {/* مساحة الإيرادات الإجمالية (Gross Revenue) */}
          <Area 
            type="monotone" 
            dataKey="revenue" 
            name="revenue" 
            stroke="#6366F1" 
            strokeWidth={2} 
            fillOpacity={1} 
            fill="url(#colorRevenue)" 
            activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF' }}
          />
          
          {/* مساحة الأرباح الصافية (Net Profit) بارزة ومحددة */}
          <Area 
            type="monotone" 
            dataKey="profit" 
            name="profit" 
            stroke="#10B981" 
            strokeWidth={2.5} 
            fillOpacity={1} 
            fill="url(#colorProfit)" 
            activeDot={{ r: 6, strokeWidth: 2, stroke: '#FFFFFF', fill: '#10B981' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}