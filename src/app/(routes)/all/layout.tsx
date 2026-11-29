import { Provider } from 'jotai';

const CommunityLayout = ({ children, preview }: LayoutProps<'/all'>) => (
  <Provider>
    {children}
    {preview}
  </Provider>
);

export default CommunityLayout;
