import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money } from './domain'

export default function SpendingChart({categories}) {
  return <div className="chart">
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={categories}>
        <CartesianGrid strokeDasharray="3 3" vertical={false}/>
        <XAxis dataKey="label"/>
        <YAxis/>
        <Tooltip formatter={value => money(value)}/>
        <Bar dataKey="amount" fill="#397459" radius={[5,5,0,0]}/>
      </BarChart>
    </ResponsiveContainer>
  </div>
}
