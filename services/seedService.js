const Department = require('../models/Department');

async function seedDepartmentsIfEmpty() {
  const count = await Department.countDocuments({});
  if (count > 0) return;

  const departments = [
    {
      name: 'Public Works Department',
      description: 'Roads, streetlights, traffic signals, infrastructure repairs',
      category: 'Public Works',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    },
    {
      name: 'Sanitation & Waste Management',
      description: 'Garbage collection, bins, drainage and cleaning',
      category: 'Sanitation & Waste Management',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    },
    {
      name: 'Water Supply & Sewerage',
      description: 'Water supply, leaks and sewerage',
      category: 'Water Supply & Sewerage',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    },
    {
      name: 'Electricity Board',
      description: 'Power supply and electrical safety',
      category: 'Electricity Board',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    },
    {
      name: 'Public Safety & Parks',
      description: 'Parks, trees and public safety infrastructure',
      category: 'Public Safety & Parks',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    },
    {
      name: 'Health & Environment',
      description: 'Public health and environmental issues',
      category: 'Health & Environment',
      contactInfo: { phone: '', email: '', address: '' },
      slaHours: { high: 24, medium: 48, low: 72 }
    }
  ];

  await Department.insertMany(departments);
  console.log('🌱 Seeded default departments');
}

module.exports = { seedDepartmentsIfEmpty };


